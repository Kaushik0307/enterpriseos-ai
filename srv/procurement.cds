using { enterpriseos as db } from '../db/schema';

@path: 'procurement'
@requires: [ 'Requester', 'Approver', 'Buyer', 'Receiver', 'AccountsPayable', 'Auditor' ]
service ProcurementService {
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity Suppliers as projection on db.Suppliers;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity Requisitions as projection on db.Requisitions;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity RequisitionLines as projection on db.RequisitionLines;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity PurchaseOrders as projection on db.PurchaseOrders;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity PurchaseOrderLines as projection on db.PurchaseOrderLines;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity GoodsReceipts as projection on db.GoodsReceipts;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity GoodsReceiptLines as projection on db.GoodsReceiptLines;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity Invoices as projection on db.Invoices;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization) }]
  entity InvoiceLines as projection on db.InvoiceLines;
  @readonly @restrict: [{ grant: 'READ', to: ['Buyer', 'Auditor'], where: (organization = $user.organization) }]
  entity AuditEvents as projection on db.AuditEvents;
  @readonly @restrict: [{ grant: 'READ', where: (organization = $user.organization and recipient = $user) }]
  entity Notifications as projection on db.Notifications;

  type DraftLine {
    description : String(120) not null;
    quantity    : Integer not null;
    unitPrice   : db.Money not null;
  }
  type ReceiptInput {
    orderLine : UUID not null;
    quantity  : Integer not null;
  }
  type InvoiceInput {
    orderLine : UUID not null;
    quantity  : Integer not null;
    unitPrice : db.Money not null;
  }
  type Session {
    username      : String;
    displayName   : String;
    organizationName : String;
    organization  : String;
    roles         : many String;
    approvalLimit : String;
  }
  type PolicySource {
    id      : String;
    title   : String;
    excerpt : String;
  }
  type PolicyAnswer {
    answer  : String;
    mode    : String;
    sources : many PolicySource;
  }
  type ReceiptProgress {
    orderLine : UUID;
    received  : Integer;
  }
  type InvoiceProgress {
    orderLine : UUID;
    matched  : Integer;
  }
  type CurrencyAnalytics {
    currency       : db.Currency;
    committedValue : String;
    matchedValue   : String;
    exceptionValue : String;
  }
  type MonthlyCommitment {
    month    : String(7);
    currency : db.Currency;
    amount   : String;
  }
  type SupplierCommitment {
    supplier : UUID;
    name     : String;
    currency : db.Currency;
    amount   : String;
  }
  type Analytics {
    requisitions         : Integer;
    pendingApprovals     : Integer;
    approvedRequisitions : Integer;
    rejectedRequisitions : Integer;
    purchaseOrders       : Integer;
    receivedOrders       : Integer;
    invoiceCount         : Integer;
    matchedInvoices      : Integer;
    invoiceExceptions    : Integer;
    currencies           : many CurrencyAnalytics;
    monthly              : many MonthlyCommitment;
    suppliers            : many SupplierCommitment;
  }

  function session() returns Session;
  function receiptProgress(orderID: UUID not null) returns many ReceiptProgress;
  function invoiceProgress(orderID: UUID not null) returns many InvoiceProgress;
  @requires: ['Approver', 'Buyer', 'AccountsPayable', 'Auditor']
  function analytics(from: Date not null, through: Date not null, supplierID: UUID) returns Analytics;
  action askPolicy(question: String(500) not null) returns PolicyAnswer;
  action markNotificationRead(notificationID: UUID not null) returns Notifications;
  @requires: 'Buyer'
  action createSupplier(code: String(30) not null, name: String(100) not null) returns Suppliers;

  @requires: 'Requester'
  action createRequisition(title: String(120) not null, description: String(1000),
    supplierID: UUID not null, currency: db.Currency not null, lines: many DraftLine) returns Requisitions;
  @requires: 'Requester'
  action submitRequisition(requisitionID: UUID not null, expectedVersion: Integer not null) returns Requisitions;
  @requires: 'Requester'
  action reviseRequisition(requisitionID: UUID not null, expectedVersion: Integer not null,
    title: String(120) not null, description: String(1000), supplierID: UUID not null,
    currency: db.Currency not null, lines: many DraftLine) returns Requisitions;
  @requires: 'Approver'
  action decideRequisition(requisitionID: UUID not null, expectedVersion: Integer not null,
    approve: Boolean not null, reason: String(500)) returns Requisitions;
  @requires: 'Buyer'
  action issueOrder(requisitionID: UUID not null, expectedVersion: Integer not null) returns PurchaseOrders;
  @requires: 'Buyer'
  action closeOrder(orderID: UUID not null, expectedVersion: Integer not null) returns PurchaseOrders;
  @requires: 'Receiver'
  action postReceipt(orderID: UUID not null, expectedVersion: Integer not null, reference: String(60) not null,
    lines: many ReceiptInput) returns GoodsReceipts;
  @requires: 'AccountsPayable'
  action registerInvoice(orderID: UUID not null, expectedVersion: Integer not null, reference: String(60) not null,
    currency: db.Currency not null, declaredTotal: db.Money not null, lines: many InvoiceInput) returns Invoices;
  @requires: 'AccountsPayable'
  action reconcileInvoice(invoiceID: UUID not null, expectedVersion: Integer not null,
    currency: db.Currency not null, declaredTotal: db.Money not null, lines: many InvoiceInput,
    reason: String(500) not null) returns Invoices;
}

annotate ProcurementService.Requisitions with @(
  UI.HeaderInfo: {
    TypeName: 'Requisition', TypeNamePlural: 'Requisitions',
    Title: { Value: title }, Description: { Value: requester }
  },
  UI.SelectionFields: [status, currency],
  UI.LineItem: [
    { Value: title, Label: 'Requisition' },
    { Value: status, Label: 'Status' },
    { Value: requester, Label: 'Requester' },
    { Value: total, Label: 'Amount' },
    { Value: currency, Label: 'Currency' },
    { Value: modifiedAt, Label: 'Updated' }
  ],
  UI.FieldGroup #Overview: {
    Data: [
      { Value: title, Label: 'Requisition' }, { Value: status, Label: 'Status' },
      { Value: requester, Label: 'Requester' }, { Value: description, Label: 'Description' },
      { Value: total, Label: 'Amount' }, { Value: currency, Label: 'Currency' },
      { Value: decisionReason, Label: 'Decision note' }
    ]
  },
  UI.Facets: [
    { $Type: 'UI.ReferenceFacet', Label: 'Overview', Target: '@UI.FieldGroup#Overview' }
  ]
);
