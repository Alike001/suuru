"""Suuru price mirror (TESTNET ONLY).

Robinhood Chain has no testnet that Reactive supports, so this copies real Robinhood Chain mainnet prices into the
Suuru test kit on Base Sepolia:
  - the traded price of each stock token (its real Uniswap v3 USDG pool) -> TestKit.move(i, price)
  - the real market price (its Chainlink 24/5 feed), only when Chainlink publishes a new round
    -> TestKit.setReal(i, price, updatedAt). So the test feeds freeze when the real ones freeze (nights, weekends).

It sends transactions with cast and a Foundry keystore (the kit's operator). Read-only on mainnet.
Usage: python3 tools/mirror.py [--once]   (env: KIT, KEYSTORE, PASSWORD_FILE; optional MIN_MOVE_BPS, EVERY)
"""
import json, os, subprocess, sys, time, datetime

RH = "https://rpc.mainnet.chain.robinhood.com"
BASE = "https://sepolia.base.org"
USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168"
# kit index -> (symbol, Robinhood token, pinned Uniswap v3 pool, Chainlink 24/5 feed)
STOCKS = [
    ("NVDA", "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC", "0xd4EB21209C4D6093f80B5b84f5C45cc093EA14a3", "0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15"),
    ("AAPL", "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9", "0xAae0d815EE56e4092a5E5C2911E676Fea50B2d6D", "0x6B22A786bAa607d76728168703a39Ea9C99f2cD0"),
    ("TSLA", "0x322F0929c4625eD5bAd873c95208D54E1c003b2d", "0xf4ACdAEEB7022862A763C9B1B885e11191c889E3", "0x4A1166a659A55625345e9515b32adECea5547C38"),
    ("SPY", "0x117cc2133c37B721F49dE2A7a74833232B3B4C0C", "0xa7Bb1AC63BBaB0C44316E6c8C455213441689167", "0x319724394D3A0e3669269846abE664Cd621f9f6A"),
    ("GME", "0x1b0E319c6A659F002271B69dB8A7df2F911c153E", "0xE9713f453aDB9245B19559790c96F470a18F2fDF", "0x27C71df6A64fB476468EdF256CF72c038baB5B67"),
]
KIT = os.environ["KIT"]
KEY = ["--keystore", os.path.expanduser(os.environ["KEYSTORE"]), "--password-file", os.path.expanduser(os.environ["PASSWORD_FILE"])]
MIN_MOVE_BPS = int(os.environ.get("MIN_MOVE_BPS", "20"))  # copy a traded-price move of at least 0.20%
EVERY = int(os.environ.get("EVERY", "60"))
STATE = os.path.join(os.path.dirname(__file__), "..", "deployments", "mirror-state.json")
LOG = os.path.join(os.path.dirname(__file__), "..", "deployments", "mirror-log.jsonl")


def cast(*args):
    return subprocess.check_output(["cast", *args], stderr=subprocess.PIPE, timeout=60).decode().strip()


def first(s):
    return s.split()[0]


def pool_price8(pool, token):
    out = cast("call", pool, "slot0()(uint160,int24,uint16,uint16,uint16,uint8,bool)", "--rpc-url", RH).split("\n")
    sp = int(first(out[0]))
    t0 = cast("call", pool, "token0()(address)", "--rpc-url", RH).lower()
    r = sp * sp  # raw token1 per raw token0, times 2^192
    if t0 == token.lower():  # stock is token0: USD per stock = r ; stock 18 dec, USD 6 dec
        return r * 10**20 // (1 << 192)
    return (1 << 192) * 10**20 // r


def feed(f):
    out = cast("call", f, "latestRoundData()(uint80,int256,uint256,uint256,uint80)", "--rpc-url", RH).split("\n")
    return int(first(out[0])), int(first(out[1])), int(first(out[3]))


def send(sig, *args):
    r = json.loads(cast("send", KIT, sig, *[str(a) for a in args], "--rpc-url", BASE, *KEY, "--json"))
    return r["transactionHash"], r["status"]


def log(entry):
    entry["at"] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    with open(LOG, "a") as fh:
        fh.write(json.dumps(entry) + "\n")
    print(json.dumps(entry), flush=True)


def once(state):
    for i, (sym, token, pool, f) in enumerate(STOCKS):
        try:
            rid, ans, upd = feed(f)
            k = f"real{i}"
            if state.get(k) != rid:
                tx, st = send("setReal(uint256,uint256,uint256)", i, ans, upd)
                state[k] = rid
                log({"stock": sym, "real": ans / 1e8, "round": rid, "updatedAt": upd, "tx": tx, "status": st})
            p = pool_price8(pool, token)
            last = state.get(f"pool{i}", 0)
            if last == 0 or abs(p - last) * 10000 >= last * MIN_MOVE_BPS:
                tx, st = send("move(uint256,uint256)", i, p)
                state[f"pool{i}"] = p
                log({"stock": sym, "traded": p / 1e8, "tx": tx, "status": st})
        except Exception as e:  # keep going: one stock or one RPC hiccup must not stop the mirror
            log({"stock": sym, "error": str(e)[:200]})
    with open(STATE, "w") as fh:
        json.dump(state, fh)


def main():
    state = json.load(open(STATE)) if os.path.exists(STATE) else {}
    while True:
        once(state)
        if "--once" in sys.argv:
            return
        time.sleep(EVERY)


if __name__ == "__main__":
    main()
