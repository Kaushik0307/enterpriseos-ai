CREATE TABLE enterpriseos_NotificationJobs (
  ID VARCHAR(36) PRIMARY KEY REFERENCES enterpriseos_Outbox(ID),
  organization VARCHAR(24) NOT NULL,
  recipient VARCHAR(100) NOT NULL,
  resource VARCHAR(36) NOT NULL,
  event VARCHAR(40) NOT NULL,
  availableAt TIMESTAMP NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  completedAt TIMESTAMP
);
CREATE TABLE enterpriseos_Notifications (
  ID VARCHAR(36) PRIMARY KEY REFERENCES enterpriseos_NotificationJobs(ID),
  organization VARCHAR(24) NOT NULL,
  recipient VARCHAR(100) NOT NULL,
  resource VARCHAR(36) NOT NULL,
  event VARCHAR(40) NOT NULL,
  createdAt TIMESTAMP NOT NULL,
  readAt TIMESTAMP
);
CREATE INDEX enterpriseos_jobs_ready ON enterpriseos_NotificationJobs (status, availableAt, ID);
CREATE INDEX enterpriseos_notifications_recipient ON enterpriseos_Notifications (organization, recipient, createdAt, ID);
CREATE VIEW ProcurementService_Notifications AS
  SELECT ID, organization, recipient, resource, event, createdAt, readAt FROM enterpriseos_Notifications;
