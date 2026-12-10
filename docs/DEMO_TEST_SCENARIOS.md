# EnterpriseOS AI demo test scenarios

Open the [hosted workbench](https://enterpriseos-ai-preview.onrender.com/workbench/) and choose **Start testing**. You get a separate practice workspace with the default dataset copied into it. **Operator** can do the procurement work. **Switch to Approver** lets you approve the Operator's requests within the INR 250,000 limit. The public workspace lasts one hour. Use only sample entries.

For the local signed-in workspace, open [port 4192](http://127.0.0.1:4192/workbench/). Use the named local accounts or your assigned roles. When you need an independent approver for a request you created, use `arjun.mehta`. The local workspace keeps its changes across restarts.

## Sample data in a persistent account

Sign in to the [persistent workbench](https://enterpriseos-ai-workspace.onrender.com/workbench/) as a workspace owner. Open **Workspaces → Load sample data** to create and open your private **Sample procurement workspace**. The starter dataset has 3 suppliers, 9 requisitions, 4 purchase orders, 3 goods receipts, and 4 invoices. The app creates the records through CAP actions, including approvals, receipt posting, invoice matching, and order closure. Use **Workspaces** to return to your original workspace.

| View | What to look for in a fresh sample workspace |
| --- | --- |
| Overview | 2 awaiting approval, 1 open order, 1 partially received order, and 1 invoice exception. |
| Requisitions | Submit your editable draft `DEMO-01`, revise your rejected request `DEMO-03`, or issue an order for approved request `DEMO-08`. |
| Purchase orders | `DEMO-09` is open. `DEMO-06` is partially received. `DEMO-07` is fully received and eligible for closure. `DEMO-05` is closed. |
| Invoices | `DEMO-INV-061` is in Exception because the invoice bills three units and only two were received. Three other invoices are matched. |
| Analytics | A date range that includes sample creation shows ₹19,200 committed, ₹6,050 matched, and ₹5,550 in exception. |
| Notifications and activity | The approval and rejection for sample requests appear in your notifications. The activity log traces the CAP actions behind each record. |

Your changes to the sample records stay in that workspace. Opening it again keeps your progress.

## Sample records

Use the **Search** field in the relevant list and enter the code or title. These are the initial values before you edit records.

| Search in | Input | Expected starting state |
| --- | --- | --- |
| Suppliers | `DEMO-PUNE-CAL` | Pune Calibration Works, active. |
| Requisitions | `DEMO-01 Pune workstation setup` | Draft, two monitors at ₹7,500, total ₹15,000. |
| Requisitions | `DEMO-02 Nashik safety restock` | Submitted, three safety kits at ₹1,200, total ₹3,600. |
| Requisitions | `DEMO-03 Nagpur conveyor review` | Rejected, total ₹500. Decision says “Confirm the equipment model.” |
| Requisitions | `DEMO-04 Nashik pump overhaul` | Submitted, 100 pump seal kits at ₹3,000, total ₹3,00,000. |
| Purchase orders | `DEMO-05 Pune warehouse scanner batch` | Closed, all three units received and matched. Invoices `DEMO-INV-051` and `DEMO-INV-052` are matched at ₹1,850 and ₹3,700. |
| Purchase orders | `DEMO-06 Pune packaging rollers` | Part received, two of three units delivered. `DEMO-INV-061` bills all three at ₹5,550 and is in Exception. |
| Purchase orders | `DEMO-07 Nagpur safety latches` | Received, four units received and matched. `DEMO-INV-071` is matched at ₹500. The order is eligible for closure. |
| Invoices | `INV-DEMO-01` | Original ₹300 sample. The billed quantity exceeds the received quantity. |

## Actions to try

| Scenario | Steps | Expected result |
| --- | --- | --- |
| Approve and notify | Switch to Approver, find DEMO-02 and approve. Switch to Operator and check Notifications. Locally use Ananya's account to read the sample's notification. | Requisition changes to Approved. A new approval notice arrives for the requester. |
| Separate duties | As Operator, create and submit a request for three roller assemblies at ₹1,850 each and try to approve as Operator. | The approval action is unavailable in the UI. CAP rejects self-approval. Switch to Approver to approve. |
| Over-limit approval | As Approver, try to approve DEMO-04. | CAP refuses approval. The request stays Submitted at ₹3,00,000. |
| Revise a rejected requisition | As Operator, open DEMO-03, revise its title to include “Model confirmed,” then submit. Locally sign in as Ananya for this sample. | Revision saves as Draft, then returns to Submitted. The prior decision remains in the audit log. |
| Prevent duplicate supplier | As Operator or Buyer, open **Suppliers → New supplier** and enter `DEMO-PUNE-CAL` with any sample name. | Duplicate supplier code is rejected. The existing supplier stays active. |
| Prevent premature closure | Inspect DEMO-06 while only two units are received. Finish receipt as below and attempt closure before reconciling the invoice. | Closure is unavailable while receiving is partial. CAP still refuses closure after receipt until the invoice is matched. |
| Reconcile a short delivery | On DEMO-06, record `DEMO-GR-062` for one unit. Then open `DEMO-INV-061` and reconcile three units at ₹1,850, declared total ₹5,550. Enter “Final unit received and verified.” | Order becomes Received. Invoice becomes Matched. Activity records the reason. The Buyer can then close the order. |
| Inspect split billing | Open DEMO-05 and inspect both linked invoices. | Matched quantities are 1 and 2. The order shows 3 matched of 3 and is Closed. |
| Close a fully matched order | As Operator or Buyer, open DEMO-07 and choose **Close order**. | The order becomes Closed and its invoice remains Matched. |
| Check analytics | With a fresh workspace, select a date range covering the last seven days and Deccan Industrial Supplies. Export CSV. | 10 requisitions, 3 pending approvals, 5 purchase orders, 3 matched invoices and 2 invoice exceptions. INR totals are ₹12,380 committed, ₹6,050 matched and ₹5,850 in exception. |
| Retrieve policy | Ask “What is the policy on duplicate supplier invoice references?” in Policy assistant. | The answer cites AP-04, which explains uniqueness by organization and supplier. |
| Verify isolation | Open the public URL in a second browser profile, start testing and paste a record link created in the first profile. | **Record unavailable.** The first profile can still open its record. |

The totals are for the fresh sample snapshot. Creating or reconciling records changes the report. The [Excel sample workbook](../output/fixtures/EnterpriseOS_AI_Sample_Data.xlsx) provides additional manual inputs.

To repeat the hosted API checks with Node.js, run `node scripts/check-hosted-practice.cjs` from the repository. It opens two temporary workspaces, verifies the expected outcomes, and confirms that the shared records stay as seeded.
