CREATE TABLE enterpriseos_NotificationJobs (
  ID NVARCHAR(36) PRIMARY KEY REFERENCES enterpriseos_Outbox(ID) DEFERRABLE INITIALLY DEFERRED,
  organization NVARCHAR(24) NOT NULL,
  recipient NVARCHAR(100) NOT NULL,
  resource NVARCHAR(36) NOT NULL,
  event NVARCHAR(40) NOT NULL,
  availableAt TIMESTAMP_TEXT NOT NULL,
  status NVARCHAR(12) NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  completedAt TIMESTAMP_TEXT
);
CREATE TABLE enterpriseos_Notifications (
  ID NVARCHAR(36) PRIMARY KEY REFERENCES enterpriseos_NotificationJobs(ID) DEFERRABLE INITIALLY DEFERRED,
  organization NVARCHAR(24) NOT NULL,
  recipient NVARCHAR(100) NOT NULL,
  resource NVARCHAR(36) NOT NULL,
  event NVARCHAR(40) NOT NULL,
  createdAt TIMESTAMP_TEXT NOT NULL,
  readAt TIMESTAMP_TEXT
);
CREATE INDEX enterpriseos_jobs_ready ON enterpriseos_NotificationJobs (status, availableAt, ID);
CREATE INDEX enterpriseos_notifications_recipient ON enterpriseos_Notifications (organization, recipient, createdAt, ID);
CREATE VIEW ProcurementService_Notifications AS
  SELECT ID, organization, recipient, resource, event, createdAt, readAt FROM enterpriseos_Notifications;
