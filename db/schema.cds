namespace enterpriseos;

using { cuid, managed } from '@sap/cds/common';

type Currency : String(3) enum { INR; USD; EUR; }
type Money : Decimal(13,2);
type ReqStatus : String(20) enum { DRAFT; SUBMITTED; APPROVED; REJECTED; ORDERED; }
type POStatus : String(20) enum { OPEN; PART_RECEIVED; RECEIVED; CLOSED; }
type InvoiceStatus : String(20) enum { MATCHED; EXCEPTION; }

entity Organizations {
  key code : String(24);
  name     : String(100) not null;
}

aspect OrganizationOwned {
  organization : String(24) not null;
}

aspect Versioned {
  version : Integer not null default 1;
}

@assert.unique: { supplierReference: [organization, code] }
entity Suppliers : cuid, OrganizationOwned {
  code   : String(30) not null;
  name   : String(100) not null;
  active : Boolean not null default true;
}

entity Requisitions : cuid, managed, OrganizationOwned, Versioned {
  title           : String(120) not null;
  description     : String(1000);
  supplier        : Association to Suppliers not null;
  requester       : String(100) not null;
  status          : ReqStatus not null;
  currency        : Currency not null;
  total           : Money not null;
  decisionReason  : String(500);
  decidedBy       : String(100);
}

@assert.unique: { requisitionPosition: [requisition, position] }
entity RequisitionLines : cuid, OrganizationOwned {
  requisition : Association to Requisitions not null;
  position    : Integer not null;
  description : String(120) not null;
  quantity    : Integer not null;
  unitPrice   : Money not null;
}

@assert.unique: { oneOrder: [requisition] }
entity PurchaseOrders : cuid, managed, OrganizationOwned, Versioned {
  requisition : Association to Requisitions not null;
  supplier    : Association to Suppliers not null;
  title       : String(120) not null;
  status      : POStatus not null;
  currency    : Currency not null;
  total       : Money not null;
}

@assert.unique: { orderPosition: [purchaseOrder, position] }
entity PurchaseOrderLines : cuid, OrganizationOwned {
  purchaseOrder : Association to PurchaseOrders not null;
  position      : Integer not null;
  description   : String(120) not null;
  quantity      : Integer not null;
  unitPrice     : Money not null;
}

@assert.unique: { receiptReference: [organization, supplier, reference] }
entity GoodsReceipts : cuid, managed, OrganizationOwned {
  purchaseOrder : Association to PurchaseOrders not null;
  supplier      : Association to Suppliers not null;
  reference     : String(60) not null;
}

@assert.unique: { receiptOrderLine: [receipt, orderLine] }
entity GoodsReceiptLines : cuid, OrganizationOwned {
  receipt       : Association to GoodsReceipts not null;
  purchaseOrder : Association to PurchaseOrders not null;
  orderLine     : Association to PurchaseOrderLines not null;
  quantity      : Integer not null;
}

@assert.unique: { invoiceReference: [organization, supplier, reference] }
entity Invoices : cuid, managed, OrganizationOwned, Versioned {
  purchaseOrder : Association to PurchaseOrders not null;
  supplier      : Association to Suppliers not null;
  reference     : String(60) not null;
  currency      : Currency not null;
  declaredTotal : Money not null;
  status        : InvoiceStatus not null;
  exceptions    : String(4000);
}

@assert.unique: { invoiceLine: [invoice, orderLine] }
entity InvoiceLines : cuid, OrganizationOwned {
  invoice   : Association to Invoices not null;
  orderLine : Association to PurchaseOrderLines not null;
  quantity  : Integer not null;
  unitPrice : Money not null;
}

entity AuditEvents : cuid, OrganizationOwned {
  occurredAt : Timestamp not null;
  actor      : String(100) not null;
  event      : String(40) not null;
  resource   : UUID not null;
  detail     : String(500);
}

entity Outbox : cuid, OrganizationOwned {
  auditEvent  : Association to AuditEvents not null;
  event       : String(40) not null;
  resource    : UUID not null;
  createdAt   : Timestamp not null;
}

entity CommandReceipts {
  key ID          : String(64);
      fingerprint : String(64) not null;
      response    : LargeString not null;
      createdAt   : Timestamp not null;
}

type NotificationEvent : String(40) enum { REQUISITION_APPROVED; REQUISITION_REJECTED; }
type JobStatus : String(12) enum { PENDING; DELIVERED; DEAD; }

entity NotificationJobs : OrganizationOwned {
  key ID       : UUID;
  recipient    : String(100) not null;
  resource     : UUID not null;
  event        : NotificationEvent not null;
  availableAt  : Timestamp not null;
  status       : JobStatus not null default 'PENDING';
  attempts     : Integer not null default 0;
  completedAt  : Timestamp;
}

entity Notifications : OrganizationOwned {
  key ID       : UUID;
  recipient    : String(100) not null;
  resource     : UUID not null;
  event        : NotificationEvent not null;
  createdAt    : Timestamp not null;
  readAt       : Timestamp;
}
