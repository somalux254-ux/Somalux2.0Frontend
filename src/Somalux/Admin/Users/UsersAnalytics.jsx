import React, { useState, useMemo } from 'react';

const UsersAnalytics = ({ rows }) => {
  const [range, setRange] = useState('month');

  const {
    kpiActive,
    kpiSignedOut,
    totalActiveNow,
  } = useMemo(() => {
    const now = new Date();
    let from;
    if (range === 'daily') {
      from = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    } else if (range === 'week') {
      from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (range === 'year') {
      from = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
    } else {
      from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    let totalActiveNowLocal = 0;
    let activePeriod = 0;
    let signedOutPeriod = 0;

    const ONLINE_WINDOW_MINUTES = 5;
    const onlineWindowMs = ONLINE_WINDOW_MINUTES * 60 * 1000;

    rows.forEach((u) => {
      const createdAt = u.created_at ? new Date(u.created_at) : null;
      const lastActiveAt = u.last_active_at ? new Date(u.last_active_at) : createdAt;
      const deactivatedAt = u.deactivated_at ? new Date(u.deactivated_at) : null;

      const isOnlineNow = !!(lastActiveAt && now.getTime() - lastActiveAt.getTime() <= onlineWindowMs);
      const isSignedOutByTimestamp = !!deactivatedAt && deactivatedAt <= now;
      const isSignedIn = !isSignedOutByTimestamp;

      if (isOnlineNow) totalActiveNowLocal += 1;

      if (isSignedIn) {
        const activityTime = lastActiveAt || createdAt;
        if (activityTime && activityTime >= from && activityTime <= now) {
          activePeriod += 1;
        }
      } else if (isSignedOutByTimestamp && deactivatedAt && deactivatedAt >= from && deactivatedAt <= now) {
        signedOutPeriod += 1;
      }
    });

    return {
      kpiActive: activePeriod,
      kpiSignedOut: signedOutPeriod,
      totalActiveNow: totalActiveNowLocal,
    };
  }, [rows, range]);

  // Only graph removed, box counts remain
  return (
    <div className="users-analytics">
      <div className="users-range-controls">
          {['daily', 'week', 'month', 'year'].map((key) => (
            <button
              key={key}
              className={`users-range-button${range === key ? ' is-selected' : ''}`}
              onClick={() => setRange(key)}
            >
              {key}
            </button>
          ))}
      </div>

      <div className="users-analytics-cards">
        <div className="users-analytics-card">
          <div className="users-analytics-card__label">Active users</div>
          <div className="users-analytics-card__value">{kpiActive}</div>
        </div>
        <div className="users-analytics-card">
          <div className="users-analytics-card__label">Signed-out users</div>
          <div className="users-analytics-card__value">{kpiSignedOut}</div>
        </div>
        <div className="users-analytics-card users-analytics-card--total">
          <div className="users-analytics-card__label">Total active now</div>
          <div className="users-analytics-card__value">{totalActiveNow}</div>
        </div>
      </div>
    </div>
  );
};

export default UsersAnalytics;