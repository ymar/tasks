-- Reminders: phones and browsers that asked for notifications (Web Push), and which reminders went out.
CREATE TABLE push_subscriptions (
  id         TEXT PRIMARY KEY,
  endpoint   TEXT NOT NULL UNIQUE,  -- the push service's address for this device; treat as a secret
  p256dh     TEXT NOT NULL,         -- the device's public key, base64url
  auth       TEXT NOT NULL,         -- shared secret for the payload encryption, base64url
  origin     TEXT NOT NULL,         -- where the app was opened, so a tap leads back there
  created_at TEXT NOT NULL
);

-- One row per task, moment and device: a reminder goes out once, and moving the task earns a new one.
CREATE TABLE reminders_sent (
  task_id         TEXT NOT NULL,
  due             TEXT NOT NULL,    -- "YYYY-MM-DD HH:MM", app time zone
  subscription_id TEXT NOT NULL,
  sent_at         TEXT NOT NULL,
  PRIMARY KEY (task_id, due, subscription_id)
);
CREATE INDEX idx_reminders_sent_at ON reminders_sent(sent_at);
