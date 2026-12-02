// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title MarketClock
/// @notice Tells whether the US stock market is OPEN, in an EXTENDED session (pre-market, after-hours and the
///         24/5 overnight session), or CLOSED (weekend or holiday), from a unix timestamp alone.
/// @dev    New York time: EST (UTC-5), or EDT (UTC-4) from the second Sunday of March 02:00 local to the first
///         Sunday of November 02:00 local. Regular session 09:30-16:00 ET, or 09:30-13:00 on early-close days.
///         CLOSED: Friday 20:00 ET to Sunday 20:00 ET, and from 20:00 ET on the evening before a full holiday to
///         20:00 ET on the holiday itself. Holiday list: NYSE "Holidays & Trading Hours", checked 2026-12-02,
///         covering 2026-2028. After 2028 only weekends close the market (see isCovered).
library MarketClock {
    enum State {
        OPEN,
        EXTENDED,
        CLOSED
    }

    uint256 internal constant DAY = 86400;
    uint256 internal constant H20 = 20 hours;
    uint256 internal constant OPEN_AT = 9 hours + 30 minutes;
    uint256 internal constant CLOSE_AT = 16 hours;
    uint256 internal constant EARLY_CLOSE_AT = 13 hours;

    /// @notice The market state at unix time `t`.
    function state(uint256 t) internal pure returns (State) {
        uint256 l = toNewYork(t);
        uint256 day = l / DAY;
        uint256 sec = l % DAY;
        uint256 wd = weekday(day); // 0 = Sunday

        if (wd == 6) return State.CLOSED;
        if (wd == 5 && sec >= H20) return State.CLOSED;
        if (wd == 0 && sec < H20) return State.CLOSED;

        (bool fullToday, bool earlyToday) = holiday(ymdOf(day));
        if (fullToday && sec < H20) return State.CLOSED;
        if (sec >= H20) {
            (bool fullTomorrow,) = holiday(ymdOf(day + 1));
            if (fullTomorrow) return State.CLOSED;
        }

        if (wd >= 1 && wd <= 5 && !fullToday) {
            uint256 closeAt = earlyToday ? EARLY_CLOSE_AT : CLOSE_AT;
            if (sec >= OPEN_AT && sec < closeAt) return State.OPEN;
        }
        return State.EXTENDED;
    }

    /// @notice True while the holiday table covers `t` (years 2026-2028).
    function isCovered(uint256 t) internal pure returns (bool) {
        (uint256 y,,) = civil(toNewYork(t) / DAY);
        return y >= 2026 && y <= 2028;
    }

    /// @notice New York local time, as seconds since the epoch.
    function toNewYork(uint256 t) internal pure returns (uint256) {
        return isDst(t) ? t - 4 hours : t - 5 hours;
    }

    /// @notice US daylight saving time at unix time `t`.
    function isDst(uint256 t) internal pure returns (bool) {
        (uint256 y,,) = civil(t / DAY);
        uint256 mar1 = daysFromCivil(y, 3, 1);
        uint256 start = (mar1 + (7 - weekday(mar1)) % 7 + 7) * DAY + 7 hours; // 2nd Sunday of March, 02:00 EST
        uint256 nov1 = daysFromCivil(y, 11, 1);
        uint256 end = (nov1 + (7 - weekday(nov1)) % 7) * DAY + 6 hours; // 1st Sunday of November, 02:00 EDT
        return t >= start && t < end;
    }

    /// @notice 0 = Sunday ... 6 = Saturday, for a day count since 1970-01-01 (a Thursday).
    function weekday(uint256 day) internal pure returns (uint256) {
        return (day + 4) % 7;
    }

    function ymdOf(uint256 day) internal pure returns (uint32) {
        (uint256 y, uint256 m, uint256 d) = civil(day);
        return uint32(y * 10000 + m * 100 + d);
    }

    /// @dev Days since 1970-01-01 to (year, month, day). Howard Hinnant's civil_from_days, for day >= 0.
    function civil(uint256 day) internal pure returns (uint256 y, uint256 m, uint256 d) {
        uint256 z = day + 719468;
        uint256 era = z / 146097;
        uint256 doe = z - era * 146097;
        uint256 yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        uint256 doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        uint256 mp = (5 * doy + 2) / 153;
        d = doy - (153 * mp + 2) / 5 + 1;
        m = mp < 10 ? mp + 3 : mp - 9;
        y = yoe + era * 400 + (m <= 2 ? 1 : 0);
    }

    /// @dev (year, month, day) to days since 1970-01-01. Hinnant's days_from_civil, for years >= 1970.
    function daysFromCivil(uint256 y, uint256 m, uint256 d) internal pure returns (uint256) {
        if (m <= 2) y -= 1;
        uint256 era = y / 400;
        uint256 yoe = y - era * 400;
        uint256 doy = (153 * (m > 2 ? m - 3 : m + 9) + 2) / 5 + d - 1;
        uint256 doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        return era * 146097 + doe - 719468;
    }

    /// @notice NYSE full holidays and 13:00 early closes, 2026-2028.
    function holiday(uint32 ymd) internal pure returns (bool full, bool early) {
        if (ymd < 20260101 || ymd > 20281231) return (false, false);
        if (ymd == 20261127 || ymd == 20261224 || ymd == 20271126 || ymd == 20281124) return (false, true);
        full = ymd == 20260101 || ymd == 20260119 || ymd == 20260216 || ymd == 20260403 || ymd == 20260525
            || ymd == 20260619 || ymd == 20260703 || ymd == 20260907 || ymd == 20261126 || ymd == 20261225
            || ymd == 20270101 || ymd == 20270118 || ymd == 20270215 || ymd == 20270326 || ymd == 20270531
            || ymd == 20270618 || ymd == 20270705 || ymd == 20270906 || ymd == 20271125 || ymd == 20271224
            || ymd == 20280117 || ymd == 20280221 || ymd == 20280414 || ymd == 20280529 || ymd == 20280619
            || ymd == 20280704 || ymd == 20280904 || ymd == 20281123 || ymd == 20281225;
    }
}
