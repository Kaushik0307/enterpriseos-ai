CREATE TABLE enterpriseos_Suppliers (
  ID NVARCHAR(36) NOT NULL,
  organization NVARCHAR(24) NOT NULL,
  code NVARCHAR(30) NOT NULL,
  name NVARCHAR(100) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_Suppliers_supplierReference UNIQUE (organization, code)
);

CREATE TABLE enterpriseos_Requisitions (
  ID NVARCHAR(36) NOT NULL,
  createdAt TIMESTAMP_TEXT,
  createdBy NVARCHAR(255),
  modifiedAt TIMESTAMP_TEXT,
  modifiedBy NVARCHAR(255),
  organization NVARCHAR(24) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  title NVARCHAR(120) NOT NULL,
  description NVARCHAR(1000),
  supplier_ID NVARCHAR(36) NOT NULL,
  requester NVARCHAR(100) NOT NULL,
  status NVARCHAR(20) NOT NULL,
  currency NVARCHAR(3) NOT NULL,
  total REAL_DECIMAL(13, 2) NOT NULL,
  decisionReason NVARCHAR(500),
  decidedBy NVARCHAR(100),
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_Requisitions_supplier
  FOREIGN KEY(supplier_ID)
  REFERENCES enterpriseos_Suppliers(ID)
  DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE enterpriseos_RequisitionLines (
  ID NVARCHAR(36) NOT NULL,
  organization NVARCHAR(24) NOT NULL,
  requisition_ID NVARCHAR(36) NOT NULL,
  position INTEGER NOT NULL,
  description NVARCHAR(120) NOT NULL,
  quantity INTEGER NOT NULL,
  unitPrice REAL_DECIMAL(13, 2) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_RequisitionLines_requisition
  FOREIGN KEY(requisition_ID)
  REFERENCES enterpriseos_Requisitions(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT enterpriseos_RequisitionLines_requisitionPosition UNIQUE (requisition_ID, position)
);

CREATE TABLE enterpriseos_PurchaseOrders (
  ID NVARCHAR(36) NOT NULL,
  createdAt TIMESTAMP_TEXT,
  createdBy NVARCHAR(255),
  modifiedAt TIMESTAMP_TEXT,
  modifiedBy NVARCHAR(255),
  organization NVARCHAR(24) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  requisition_ID NVARCHAR(36) NOT NULL,
  supplier_ID NVARCHAR(36) NOT NULL,
  title NVARCHAR(120) NOT NULL,
  status NVARCHAR(20) NOT NULL,
  currency NVARCHAR(3) NOT NULL,
  total REAL_DECIMAL(13, 2) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_PurchaseOrders_requisition
  FOREIGN KEY(requisition_ID)
  REFERENCES enterpriseos_Requisitions(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT c__enterpriseos_PurchaseOrders_supplier
  FOREIGN KEY(supplier_ID)
  REFERENCES enterpriseos_Suppliers(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT enterpriseos_PurchaseOrders_oneOrder UNIQUE (requisition_ID)
);

CREATE TABLE enterpriseos_PurchaseOrderLines (
  ID NVARCHAR(36) NOT NULL,
  organization NVARCHAR(24) NOT NULL,
  purchaseOrder_ID NVARCHAR(36) NOT NULL,
  position INTEGER NOT NULL,
  description NVARCHAR(120) NOT NULL,
  quantity INTEGER NOT NULL,
  unitPrice REAL_DECIMAL(13, 2) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_PurchaseOrderLines_purchaseOrder
  FOREIGN KEY(purchaseOrder_ID)
  REFERENCES enterpriseos_PurchaseOrders(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT enterpriseos_PurchaseOrderLines_orderPosition UNIQUE (purchaseOrder_ID, position)
);

CREATE TABLE enterpriseos_GoodsReceipts (
  ID NVARCHAR(36) NOT NULL,
  createdAt TIMESTAMP_TEXT,
  createdBy NVARCHAR(255),
  modifiedAt TIMESTAMP_TEXT,
  modifiedBy NVARCHAR(255),
  organization NVARCHAR(24) NOT NULL,
  purchaseOrder_ID NVARCHAR(36) NOT NULL,
  supplier_ID NVARCHAR(36) NOT NULL,
  reference NVARCHAR(60) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_GoodsReceipts_purchaseOrder
  FOREIGN KEY(purchaseOrder_ID)
  REFERENCES enterpriseos_PurchaseOrders(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT c__enterpriseos_GoodsReceipts_supplier
  FOREIGN KEY(supplier_ID)
  REFERENCES enterpriseos_Suppliers(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT enterpriseos_GoodsReceipts_receiptReference UNIQUE (organization, supplier_ID, reference)
);

CREATE TABLE enterpriseos_GoodsReceiptLines (
  ID NVARCHAR(36) NOT NULL,
  organization NVARCHAR(24) NOT NULL,
  receipt_ID NVARCHAR(36) NOT NULL,
  purchaseOrder_ID NVARCHAR(36) NOT NULL,
  orderLine_ID NVARCHAR(36) NOT NULL,
  quantity INTEGER NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_GoodsReceiptLines_receipt
  FOREIGN KEY(receipt_ID)
  REFERENCES enterpriseos_GoodsReceipts(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT c__enterpriseos_GoodsReceiptLines_purchaseOrder
  FOREIGN KEY(purchaseOrder_ID)
  REFERENCES enterpriseos_PurchaseOrders(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT c__enterpriseos_GoodsReceiptLines_orderLine
  FOREIGN KEY(orderLine_ID)
  REFERENCES enterpriseos_PurchaseOrderLines(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT enterpriseos_GoodsReceiptLines_receiptOrderLine UNIQUE (receipt_ID, orderLine_ID)
);

CREATE TABLE enterpriseos_Invoices (
  ID NVARCHAR(36) NOT NULL,
  createdAt TIMESTAMP_TEXT,
  createdBy NVARCHAR(255),
  modifiedAt TIMESTAMP_TEXT,
  modifiedBy NVARCHAR(255),
  organization NVARCHAR(24) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  purchaseOrder_ID NVARCHAR(36) NOT NULL,
  supplier_ID NVARCHAR(36) NOT NULL,
  reference NVARCHAR(60) NOT NULL,
  currency NVARCHAR(3) NOT NULL,
  declaredTotal REAL_DECIMAL(13, 2) NOT NULL,
  status NVARCHAR(20) NOT NULL,
  exceptions NVARCHAR(4000),
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_Invoices_purchaseOrder
  FOREIGN KEY(purchaseOrder_ID)
  REFERENCES enterpriseos_PurchaseOrders(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT c__enterpriseos_Invoices_supplier
  FOREIGN KEY(supplier_ID)
  REFERENCES enterpriseos_Suppliers(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT enterpriseos_Invoices_invoiceReference UNIQUE (organization, supplier_ID, reference)
);

CREATE TABLE enterpriseos_InvoiceLines (
  ID NVARCHAR(36) NOT NULL,
  organization NVARCHAR(24) NOT NULL,
  invoice_ID NVARCHAR(36) NOT NULL,
  orderLine_ID NVARCHAR(36) NOT NULL,
  quantity INTEGER NOT NULL,
  unitPrice REAL_DECIMAL(13, 2) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_InvoiceLines_invoice
  FOREIGN KEY(invoice_ID)
  REFERENCES enterpriseos_Invoices(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT c__enterpriseos_InvoiceLines_orderLine
  FOREIGN KEY(orderLine_ID)
  REFERENCES enterpriseos_PurchaseOrderLines(ID)
  DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT enterpriseos_InvoiceLines_invoiceLine UNIQUE (invoice_ID, orderLine_ID)
);

CREATE TABLE enterpriseos_AuditEvents (
  ID NVARCHAR(36) NOT NULL,
  organization NVARCHAR(24) NOT NULL,
  occurredAt TIMESTAMP_TEXT NOT NULL,
  actor NVARCHAR(100) NOT NULL,
  event NVARCHAR(40) NOT NULL,
  resource NVARCHAR(36) NOT NULL,
  detail NVARCHAR(500),
  PRIMARY KEY(ID)
);

CREATE TABLE enterpriseos_Organizations (
  code NVARCHAR(24) NOT NULL,
  name NVARCHAR(100) NOT NULL,
  PRIMARY KEY(code)
);

CREATE TABLE enterpriseos_Outbox (
  ID NVARCHAR(36) NOT NULL,
  organization NVARCHAR(24) NOT NULL,
  auditEvent_ID NVARCHAR(36) NOT NULL,
  event NVARCHAR(40) NOT NULL,
  resource NVARCHAR(36) NOT NULL,
  createdAt TIMESTAMP_TEXT NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT c__enterpriseos_Outbox_auditEvent
  FOREIGN KEY(auditEvent_ID)
  REFERENCES enterpriseos_AuditEvents(ID)
  DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE enterpriseos_CommandReceipts (
  ID NVARCHAR(64) NOT NULL,
  fingerprint NVARCHAR(64) NOT NULL,
  response NCLOB NOT NULL,
  createdAt TIMESTAMP_TEXT NOT NULL,
  PRIMARY KEY(ID)
);

CREATE TABLE cds_outbox_Messages (
  ID NVARCHAR(36) NOT NULL,
  timestamp TIMESTAMP_TEXT,
  target NVARCHAR(255),
  msg NCLOB,
  attempts INTEGER DEFAULT 0,
  "partition" INTEGER DEFAULT 0,
  lastError NCLOB,
  lastAttemptTimestamp TIMESTAMP_TEXT,
  status NVARCHAR(23),
  task NVARCHAR(255),
  appid NVARCHAR(255),
  PRIMARY KEY(ID)
);

CREATE VIEW ProcurementService_Suppliers AS SELECT
  Suppliers_0.ID,
  Suppliers_0.organization,
  Suppliers_0.code,
  Suppliers_0.name,
  Suppliers_0.active
FROM enterpriseos_Suppliers AS Suppliers_0;

CREATE VIEW ProcurementService_Requisitions AS SELECT
  Requisitions_0.ID,
  Requisitions_0.createdAt,
  Requisitions_0.createdBy,
  Requisitions_0.modifiedAt,
  Requisitions_0.modifiedBy,
  Requisitions_0.organization,
  Requisitions_0.version,
  Requisitions_0.title,
  Requisitions_0.description,
  Requisitions_0.supplier_ID,
  Requisitions_0.requester,
  Requisitions_0.status,
  Requisitions_0.currency,
  Requisitions_0.total,
  Requisitions_0.decisionReason,
  Requisitions_0.decidedBy
FROM enterpriseos_Requisitions AS Requisitions_0;

CREATE VIEW ProcurementService_RequisitionLines AS SELECT
  RequisitionLines_0.ID,
  RequisitionLines_0.organization,
  RequisitionLines_0.requisition_ID,
  RequisitionLines_0.position,
  RequisitionLines_0.description,
  RequisitionLines_0.quantity,
  RequisitionLines_0.unitPrice
FROM enterpriseos_RequisitionLines AS RequisitionLines_0;

CREATE VIEW ProcurementService_PurchaseOrders AS SELECT
  PurchaseOrders_0.ID,
  PurchaseOrders_0.createdAt,
  PurchaseOrders_0.createdBy,
  PurchaseOrders_0.modifiedAt,
  PurchaseOrders_0.modifiedBy,
  PurchaseOrders_0.organization,
  PurchaseOrders_0.version,
  PurchaseOrders_0.requisition_ID,
  PurchaseOrders_0.supplier_ID,
  PurchaseOrders_0.title,
  PurchaseOrders_0.status,
  PurchaseOrders_0.currency,
  PurchaseOrders_0.total
FROM enterpriseos_PurchaseOrders AS PurchaseOrders_0;

CREATE VIEW ProcurementService_PurchaseOrderLines AS SELECT
  PurchaseOrderLines_0.ID,
  PurchaseOrderLines_0.organization,
  PurchaseOrderLines_0.purchaseOrder_ID,
  PurchaseOrderLines_0.position,
  PurchaseOrderLines_0.description,
  PurchaseOrderLines_0.quantity,
  PurchaseOrderLines_0.unitPrice
FROM enterpriseos_PurchaseOrderLines AS PurchaseOrderLines_0;

CREATE VIEW ProcurementService_GoodsReceipts AS SELECT
  GoodsReceipts_0.ID,
  GoodsReceipts_0.createdAt,
  GoodsReceipts_0.createdBy,
  GoodsReceipts_0.modifiedAt,
  GoodsReceipts_0.modifiedBy,
  GoodsReceipts_0.organization,
  GoodsReceipts_0.purchaseOrder_ID,
  GoodsReceipts_0.supplier_ID,
  GoodsReceipts_0.reference
FROM enterpriseos_GoodsReceipts AS GoodsReceipts_0;

CREATE VIEW ProcurementService_GoodsReceiptLines AS SELECT
  GoodsReceiptLines_0.ID,
  GoodsReceiptLines_0.organization,
  GoodsReceiptLines_0.receipt_ID,
  GoodsReceiptLines_0.purchaseOrder_ID,
  GoodsReceiptLines_0.orderLine_ID,
  GoodsReceiptLines_0.quantity
FROM enterpriseos_GoodsReceiptLines AS GoodsReceiptLines_0;

CREATE VIEW ProcurementService_Invoices AS SELECT
  Invoices_0.ID,
  Invoices_0.createdAt,
  Invoices_0.createdBy,
  Invoices_0.modifiedAt,
  Invoices_0.modifiedBy,
  Invoices_0.organization,
  Invoices_0.version,
  Invoices_0.purchaseOrder_ID,
  Invoices_0.supplier_ID,
  Invoices_0.reference,
  Invoices_0.currency,
  Invoices_0.declaredTotal,
  Invoices_0.status,
  Invoices_0.exceptions
FROM enterpriseos_Invoices AS Invoices_0;

CREATE VIEW ProcurementService_InvoiceLines AS SELECT
  InvoiceLines_0.ID,
  InvoiceLines_0.organization,
  InvoiceLines_0.invoice_ID,
  InvoiceLines_0.orderLine_ID,
  InvoiceLines_0.quantity,
  InvoiceLines_0.unitPrice
FROM enterpriseos_InvoiceLines AS InvoiceLines_0;

CREATE VIEW ProcurementService_AuditEvents AS SELECT
  AuditEvents_0.ID,
  AuditEvents_0.organization,
  AuditEvents_0.occurredAt,
  AuditEvents_0.actor,
  AuditEvents_0.event,
  AuditEvents_0.resource,
  AuditEvents_0.detail
FROM enterpriseos_AuditEvents AS AuditEvents_0;

CREATE INDEX enterpriseos_requisitions_org_updated ON enterpriseos_Requisitions (organization, modifiedAt DESC, ID);
CREATE INDEX enterpriseos_orders_org_updated ON enterpriseos_PurchaseOrders (organization, modifiedAt DESC, ID);
CREATE INDEX enterpriseos_receipts_org_order ON enterpriseos_GoodsReceiptLines (organization, purchaseOrder_ID);
CREATE INDEX enterpriseos_invoices_org_updated ON enterpriseos_Invoices (organization, modifiedAt DESC, ID);
CREATE INDEX enterpriseos_audit_org_occurred ON enterpriseos_AuditEvents (organization, occurredAt DESC, ID);
CREATE INDEX enterpriseos_invoices_org_order_status ON enterpriseos_Invoices (organization, purchaseOrder_ID, status);
