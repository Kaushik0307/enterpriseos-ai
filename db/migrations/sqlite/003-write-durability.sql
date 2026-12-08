CREATE TABLE enterpriseos_CommandReceipts (
  ID NVARCHAR(64) NOT NULL,
  fingerprint NVARCHAR(64) NOT NULL,
  response NCLOB NOT NULL,
  createdAt TIMESTAMP_TEXT NOT NULL,
  PRIMARY KEY(ID)
);

CREATE INDEX enterpriseos_requisitions_org_updated ON enterpriseos_Requisitions (organization, modifiedAt DESC, ID);
CREATE INDEX enterpriseos_orders_org_updated ON enterpriseos_PurchaseOrders (organization, modifiedAt DESC, ID);
CREATE INDEX enterpriseos_receipts_org_order ON enterpriseos_GoodsReceiptLines (organization, purchaseOrder_ID);
CREATE INDEX enterpriseos_invoices_org_updated ON enterpriseos_Invoices (organization, modifiedAt DESC, ID);
CREATE INDEX enterpriseos_audit_org_occurred ON enterpriseos_AuditEvents (organization, occurredAt DESC, ID);
