CREATE TABLE enterpriseos_Suppliers (
  ID VARCHAR(36) NOT NULL,
  organization VARCHAR(24) NOT NULL,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(100) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_Suppliers_supplierReference UNIQUE (organization, code)
);

CREATE TABLE enterpriseos_Requisitions (
  ID VARCHAR(36) NOT NULL,
  createdAt TIMESTAMP,
  createdBy VARCHAR(255),
  modifiedAt TIMESTAMP,
  modifiedBy VARCHAR(255),
  organization VARCHAR(24) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  title VARCHAR(120) NOT NULL,
  description VARCHAR(1000),
  supplier_ID VARCHAR(36) NOT NULL,
  requester VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL,
  currency VARCHAR(3) NOT NULL,
  total DECIMAL(13, 2) NOT NULL,
  decisionReason VARCHAR(500),
  decidedBy VARCHAR(100),
  PRIMARY KEY(ID)
);

CREATE TABLE enterpriseos_RequisitionLines (
  ID VARCHAR(36) NOT NULL,
  organization VARCHAR(24) NOT NULL,
  requisition_ID VARCHAR(36) NOT NULL,
  position INTEGER NOT NULL,
  description VARCHAR(120) NOT NULL,
  quantity INTEGER NOT NULL,
  unitPrice DECIMAL(13, 2) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_RequisitionLines_requisitionPosition UNIQUE (requisition_ID, position)
);

CREATE TABLE enterpriseos_PurchaseOrders (
  ID VARCHAR(36) NOT NULL,
  createdAt TIMESTAMP,
  createdBy VARCHAR(255),
  modifiedAt TIMESTAMP,
  modifiedBy VARCHAR(255),
  organization VARCHAR(24) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  requisition_ID VARCHAR(36) NOT NULL,
  supplier_ID VARCHAR(36) NOT NULL,
  title VARCHAR(120) NOT NULL,
  status VARCHAR(20) NOT NULL,
  currency VARCHAR(3) NOT NULL,
  total DECIMAL(13, 2) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_PurchaseOrders_oneOrder UNIQUE (requisition_ID)
);

CREATE TABLE enterpriseos_PurchaseOrderLines (
  ID VARCHAR(36) NOT NULL,
  organization VARCHAR(24) NOT NULL,
  purchaseOrder_ID VARCHAR(36) NOT NULL,
  position INTEGER NOT NULL,
  description VARCHAR(120) NOT NULL,
  quantity INTEGER NOT NULL,
  unitPrice DECIMAL(13, 2) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_PurchaseOrderLines_orderPosition UNIQUE (purchaseOrder_ID, position)
);

CREATE TABLE enterpriseos_GoodsReceipts (
  ID VARCHAR(36) NOT NULL,
  createdAt TIMESTAMP,
  createdBy VARCHAR(255),
  modifiedAt TIMESTAMP,
  modifiedBy VARCHAR(255),
  organization VARCHAR(24) NOT NULL,
  purchaseOrder_ID VARCHAR(36) NOT NULL,
  supplier_ID VARCHAR(36) NOT NULL,
  reference VARCHAR(60) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_GoodsReceipts_receiptReference UNIQUE (organization, supplier_ID, reference)
);

CREATE TABLE enterpriseos_GoodsReceiptLines (
  ID VARCHAR(36) NOT NULL,
  organization VARCHAR(24) NOT NULL,
  receipt_ID VARCHAR(36) NOT NULL,
  purchaseOrder_ID VARCHAR(36) NOT NULL,
  orderLine_ID VARCHAR(36) NOT NULL,
  quantity INTEGER NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_GoodsReceiptLines_receiptOrderLine UNIQUE (receipt_ID, orderLine_ID)
);

CREATE TABLE enterpriseos_Invoices (
  ID VARCHAR(36) NOT NULL,
  createdAt TIMESTAMP,
  createdBy VARCHAR(255),
  modifiedAt TIMESTAMP,
  modifiedBy VARCHAR(255),
  organization VARCHAR(24) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  purchaseOrder_ID VARCHAR(36) NOT NULL,
  supplier_ID VARCHAR(36) NOT NULL,
  reference VARCHAR(60) NOT NULL,
  currency VARCHAR(3) NOT NULL,
  declaredTotal DECIMAL(13, 2) NOT NULL,
  status VARCHAR(20) NOT NULL,
  exceptions VARCHAR(4000),
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_Invoices_oneInvoice UNIQUE (purchaseOrder_ID),
  CONSTRAINT enterpriseos_Invoices_invoiceReference UNIQUE (organization, supplier_ID, reference)
);

CREATE TABLE enterpriseos_InvoiceLines (
  ID VARCHAR(36) NOT NULL,
  organization VARCHAR(24) NOT NULL,
  invoice_ID VARCHAR(36) NOT NULL,
  orderLine_ID VARCHAR(36) NOT NULL,
  quantity INTEGER NOT NULL,
  unitPrice DECIMAL(13, 2) NOT NULL,
  PRIMARY KEY(ID),
  CONSTRAINT enterpriseos_InvoiceLines_invoiceLine UNIQUE (invoice_ID, orderLine_ID)
);

CREATE TABLE enterpriseos_AuditEvents (
  ID VARCHAR(36) NOT NULL,
  organization VARCHAR(24) NOT NULL,
  occurredAt TIMESTAMP NOT NULL,
  actor VARCHAR(100) NOT NULL,
  event VARCHAR(40) NOT NULL,
  resource VARCHAR(36) NOT NULL,
  detail VARCHAR(500),
  PRIMARY KEY(ID)
);

CREATE TABLE enterpriseos_Organizations (
  code VARCHAR(24) NOT NULL,
  name VARCHAR(100) NOT NULL,
  PRIMARY KEY(code)
);

CREATE TABLE enterpriseos_Outbox (
  ID VARCHAR(36) NOT NULL,
  organization VARCHAR(24) NOT NULL,
  auditEvent_ID VARCHAR(36) NOT NULL,
  event VARCHAR(40) NOT NULL,
  resource VARCHAR(36) NOT NULL,
  createdAt TIMESTAMP NOT NULL,
  PRIMARY KEY(ID)
);

CREATE TABLE cds_outbox_Messages (
  ID VARCHAR(36) NOT NULL,
  timestamp TIMESTAMP,
  target VARCHAR(255),
  msg TEXT,
  attempts INTEGER DEFAULT 0,
  partition INTEGER DEFAULT 0,
  lastError TEXT,
  lastAttemptTimestamp TIMESTAMP,
  status VARCHAR(23),
  task VARCHAR(255),
  appid VARCHAR(255),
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
