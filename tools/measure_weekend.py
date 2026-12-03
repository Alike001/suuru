import json,subprocess,sys
R="https://rpc.mainnet.chain.robinhood.com"
def logs(addr,a,b,topic=None):
    out=[];step=500000
    for x in range(a,b+1,step):
        y=min(b,x+step-1)
        cmd=["cast","logs","--rpc-url",R,"--address",addr,"--from-block",str(x),"--to-block",str(y),"--json"]
        if topic: cmd.insert(2,topic)
        out+=json.loads(subprocess.check_output(cmd))
    return out
toks=json.load(open(sys.argv[1]))["tokens"]
a,b=int(sys.argv[2]),int(sys.argv[3]); syms=sys.argv[4].split(",")
AU="0x0559884fd3a460db3073b7fc896cc77986f16e378210ded43186175bf646fc5f"
SW="0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67"
def agg(feed): return subprocess.check_output(["cast","call",feed,"aggregator()(address)","--rpc-url",R]).decode().strip()
def price_before(feed,blk):
    o=subprocess.check_output(["cast","call",feed,"latestRoundData()(uint80,int256,uint256,uint256,uint80)","--rpc-url",R,"--block",str(blk)]).decode().split("\n")
    return int(o[1].split()[0])/1e8, int(o[3].split()[0])
for t in toks:
    if t["symbol"] not in syms: continue
    A=agg(t["feed"]); fu=[l for l in logs(A,a,b) if l["topics"][0]==AU]
    pre=[l for l in logs(A,a-1500000,a-1) if l["topics"][0]==AU]
    fp=int(pre[-1]["topics"][1],16)/1e8; fts=int(pre[-1]["data"],16)
    sw=logs(t["pool"],a,b,SW)
    t0=subprocess.check_output(["cast","call",t["pool"],"token0()(address)","--rpc-url",R]).decode().strip().lower()
    prices=[];vol=0
    for l in sw:
        d=l["data"][2:]; w=[d[i:i+64] for i in range(0,len(d),64)]
        a0=int(w[0],16); a0=a0-(1<<256) if a0>>255 else a0
        a1=int(w[1],16); a1=a1-(1<<256) if a1>>255 else a1
        sp=int(w[2],16); r=(sp/2**96)**2
        if t0==t["address"].lower(): p=r*1e18/1e6; usd=abs(a1)/1e6
        else: p=1/(r)*1e18/1e6 if r else 0; usd=abs(a0)/1e6
        prices.append(p); vol+=usd
    dev=max([abs(p-fp)/fp*100 for p in prices],default=0)
    print(f'{t["symbol"]}: feed updates={len(fu)} feed@start={fp:.2f} (age {(int(sys.argv[5])-fts)/3600:.1f}h at start) swaps={len(sw)} vol=${vol:,.0f} pool range={min(prices,default=0):.2f}-{max(prices,default=0):.2f} maxdev={dev:.2f}%',flush=True)
