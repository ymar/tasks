-- The Icebox: undated tasks you are not committing to. They stay out of the Inbox until pulled back.
-- Set when a task goes to the Icebox; cleared when it gets a day, a deadline, or goes back to the Inbox.
ALTER TABLE tasks ADD COLUMN iced_at TEXT;
