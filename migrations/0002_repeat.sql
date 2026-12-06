-- Recurring tasks: Daily, Weekdays, Weekly, Monthly or Yearly. NULL = does not repeat.
ALTER TABLE tasks ADD COLUMN repeat TEXT;
