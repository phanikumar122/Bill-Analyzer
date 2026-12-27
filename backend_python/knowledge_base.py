"""Reference domain knowledge base for bill explanations, tax notes, and dispute guidance.

All entries are educational reference notes grounded in common Indian and general
utility/telecom/medical billing structures — not legal, tax, or medical advice.
"""

from __future__ import annotations

from typing import Any

DISCLAIMER = (
    "Reference guidance only — confirm current tariff slabs, tax exemptions, "
    "and dispute deadlines directly with your provider or regulator."
)

# Each entry has a stable ID so policy citations [P-...] remain reproducible across restarts.
KNOWLEDGE_BASE: list[dict[str, Any]] = [
    {
        "id": "elec-fac",
        "billType": "electricity",
        "topic": "Fuel Adjustment Charges (FAC / FPPCA)",
        "jurisdiction": "India & General Utilities",
        "source": "General utility tariff structure reference",
        "content": (
            "Fuel Adjustment Charges (also labeled FAC, FCA, FPPCA, or fuel surcharge) recover "
            "short-term changes in fuel or power purchase costs relative to the base tariff approved "
            "by the electricity regulator. FAC is normally billed per kWh consumed and should vary "
            "with your metered units and the published monthly/quarterly rate. To verify a spike, "
            "compare both kWh consumption and the per-unit FAC rate against the previous cycle."
        ),
        "keywords": "fuel adjustment fac fppca surcharge kwh electricity tariff spike energy",
    },
    {
        "id": "elec-fixed",
        "billType": "electricity",
        "topic": "Fixed Charges, Demand Charges & Energy Slabs",
        "jurisdiction": "India & General Utilities",
        "source": "General utility tariff structure reference",
        "content": (
            "Electricity statements typically separate Fixed/Demand charges (tied to sanctioned load "
            "in kW or kVA, unchanged even with zero usage) from Energy charges (telescopic per-kWh "
            "slabs where higher usage enters higher price tiers). If fixed charges jump without a "
            "sanctioned-load change, or if energy charges increase sharply with flat kWh readings, "
            "ask for the meter reading photo and tariff slab schedule for both billing cycles."
        ),
        "keywords": "fixed charges demand charge energy slab telescopic sanctioned load meter kwh",
    },
    {
        "id": "elec-duty-gst",
        "billType": "electricity",
        "topic": "Electricity Duty & Tax Treatment",
        "jurisdiction": "India",
        "source": "Educational GST & state electricity duty reference",
        "content": (
            "In India, the supply of electricity itself is generally exempt from GST, while states "
            "levy Electricity Duty or municipal energy tax according to state schedules. Ancillary "
            "provider services (such as meter testing fees, reconnection charges, or duplicate bill "
            "fees) can attract GST separately depending on current notifications. Verify whether duty "
            "is applied only on eligible energy/tariff lines and not on refundable credits or deposits."
        ),
        "keywords": "electricity duty gst exempt tax levy state utility ancillary fee",
    },
    {
        "id": "elec-duplicate-fee",
        "billType": "electricity",
        "topic": "Duplicate Service Fees & Estimated Readings",
        "jurisdiction": "General Utilities",
        "source": "Consumer utility billing audit checklist",
        "content": (
            "Repeated identical service fees (for example, two identical Service Fee charges on the "
            "same statement) are a high-priority audit flag unless each line maps to a distinct "
            "service event, meter, or date. For estimated meter readings ('EST' or 'average billing'), "
            "submit a timestamped meter photo showing the serial number and kWh reading to request "
            "a revised statement before the due date."
        ),
        "keywords": "duplicate service fee repeated twice estimated meter reading electricity dispute",
    },
    {
        "id": "tax-gst-telecom",
        "billType": "mobile",
        "topic": "GST Breakdown on Telecom & Broadband Bills",
        "jurisdiction": "India",
        "source": "Educational GST invoice reference",
        "content": (
            "Telecom and broadband services in India are generally subject to 18% GST (shown either "
            "as 9% CGST + 9% SGST for intra-state supply, or 18% IGST for inter-state supply). "
            "Discounts or loyalty credits shown before the taxable subtotal should reduce the taxable "
            "value before GST is calculated; post-tax credits reduce only the final payable amount. "
            "Check that GST rate multiplied by the taxable base matches the tax line on the bill."
        ),
        "keywords": "gst cgst sgst igst 18% tax telecom mobile broadband internet discount taxable value",
    },
    {
        "id": "mobile-vas",
        "billType": "mobile",
        "topic": "Recurring Add-ons, Streaming Bundles & VAS Charges",
        "jurisdiction": "India & General Telecom",
        "source": "Consumer telecom billing checklist",
        "content": (
            "Mobile bills often include recurring subscriptions, streaming add-ons, caller tunes, "
            "or value-added services (VAS) separate from the base postpaid plan. Confirm explicit "
            "consent or activation SMS records for every add-on line. If an unwanted subscription "
            "recurs, request immediate deactivation, written confirmation with a service request (SR) "
            "number, and a credit reversal for unauthorized cycles."
        ),
        "keywords": "mobile streaming subscription vas add-on recurring unauthorized postpaid deactivation",
    },
    {
        "id": "mobile-roaming",
        "billType": "mobile",
        "topic": "Roaming, Overage & Late Fee Disputes",
        "jurisdiction": "General Telecom",
        "source": "Consumer telecom billing checklist",
        "content": (
            "International or national roaming charges, SMS/data overage fees, and late payment "
            "penalties require itemized call/data detail records (CDRs) to verify. When disputing "
            "a mobile bill, pay the undisputed portion if required to keep service active, quote the "
            "account number and billing cycle, and request escalation to the provider's appellate or "
            "nodal desk if first-level support does not resolve it within the stated SLA."
        ),
        "keywords": "roaming overage data penalty late fee cdr itemized escalation nodal dispute mobile",
    },
    {
        "id": "internet-equipment",
        "billType": "internet",
        "topic": "Router/ONT Rental, Installation & Plan Charges",
        "jurisdiction": "India & General Broadband",
        "source": "Broadband billing audit checklist",
        "content": (
            "Broadband invoices commonly combine a monthly plan fee, router/ONT/modem rental, "
            "static IP add-ons, and one-time installation or activation fees. Confirm whether a "
            "security deposit or promotional waiver exempts router rental. When returning hardware, "
            "retain the handover receipt and serial number so equipment charges stop on the next cycle."
        ),
        "keywords": "internet broadband fiber router ont modem rental installation deposit waiver equipment",
    },
    {
        "id": "internet-late-credit",
        "billType": "internet",
        "topic": "Late Fees, Loyalty Discounts & Outage Credits",
        "jurisdiction": "General Broadband",
        "source": "Broadband billing audit checklist",
        "content": (
            "Verify that any late fee matches the grace period and cap stated in your plan terms, "
            "and confirm whether an on-time payment receipt or bank reference refutes it. Check that "
            "promotional loyalty discounts and credits carry a negative sign (or 'CR') and actually "
            "subtract from the final payable total rather than being added. For prolonged outages, "
            "reference trouble-ticket numbers and outage timestamps when requesting a pro-rata credit."
        ),
        "keywords": "internet broadband late fee loyalty discount credit cr refund waiver outage sla",
    },
    {
        "id": "med-itemized",
        "billType": "medical",
        "topic": "Itemized Medical Bills, Duplicates & Unbundling",
        "jurisdiction": "India & General Healthcare",
        "source": "Patient billing audit checklist",
        "content": (
            "Always request a fully itemized statement listing each consultation, diagnostic/lab "
            "test, medication, and procedure with date, quantity, unit rate, and code. Watch for "
            "duplicate entries on the same date, services you did not receive, and unbundled charges "
            "where components normally included inside a consultation or package are billed separately. "
            "Compare hospital charges against the insurer's Explanation of Benefits (EOB) before paying."
        ),
        "keywords": "medical hospital clinic itemized lab test consultation duplicate unbundling eob cpt",
    },
    {
        "id": "med-insurance-gst",
        "billType": "medical",
        "topic": "Insurance Credits, Co-pay & Healthcare GST Notes",
        "jurisdiction": "India & General Healthcare",
        "source": "Educational healthcare billing reference",
        "content": (
            "An insurance credit or TPA cashless settlement should appear as a negative deduction "
            "against the gross medical bill, leaving only the patient's co-pay, deductible, or "
            "non-payable consumables due. In India, core clinical healthcare services by authorized "
            "practitioners and establishments are generally GST-exempt, whereas certain non-essential "
            "consumables, medicines, or specified room rent categories may carry GST depending on rules. "
            "Request a breakdown separating covered amounts, disallowed items, and any applied tax."
        ),
        "keywords": "medical insurance credit tpa copay deductible reimbursement gst exempt clinic lab",
    },
    {
        "id": "general-reconcile",
        "billType": "other",
        "topic": "Reconciliation & Credit/CR Sign Conventions",
        "jurisdiction": "General Billing",
        "source": "Smart Bill Analyzer audit standard",
        "content": (
            "Every statement should reconcile: sum(positive charges) + sum(taxes and fees) - "
            "sum(credits, rebates, discounts, and CR adjustments) = Total Due (allowing at most "
            "0.01-0.02 rounding tolerance). If itemized charges do not sum to the printed total, "
            "check for carried-forward arrears, previous payments, rounded subtotals, omitted pages, "
            "or OCR misreads of parentheses '(100.00)' and trailing 'CR' suffixes."
        ),
        "keywords": "reconcile total mismatch arithmetic sum rounding credit cr discount arrears balance",
    },
    {
        "id": "general-dispute",
        "billType": "other",
        "topic": "Evidence Checklist & Dispute Escalation Ladder",
        "jurisdiction": "General Consumer Rights",
        "source": "Consumer billing dispute checklist",
        "content": (
            "An effective billing dispute stays factual, concise, and documented: (1) cite the "
            "account number, invoice/statement period, due date, and exact disputed line items with "
            "currency amounts; (2) attach supporting evidence (prior cycle statement, meter photo, "
            "payment confirmation, or EOB); (3) request a specific remedy (itemized clarification, "
            "reversal/credit, or revised invoice) and a written confirmation/ticket ID within 7-10 "
            "business days; (4) escalate to nodal/appellate support or a consumer ombudsman if unresolved."
        ),
        "keywords": "dispute escalation evidence email letter ticket refund reversal ombudsman complaint",
    },
    {
        "id": "general-spike",
        "billType": "other",
        "topic": "Investigating Month-over-Month Bill Spikes",
        "jurisdiction": "General Billing",
        "source": "Smart Bill Analyzer audit standard",
        "content": (
            "When a bill increases by more than 25% over the prior comparable cycle, decompose the "
            "delta into four buckets: (a) usage/consumption volume change, (b) tariff/rate or slab "
            "change, (c) newly added one-time fees, duplicate lines, or expired promotional discounts, "
            "and (d) tax/duty recalculation on the higher base. Only compare statements sharing the "
            "same provider, account number, bill type, and currency."
        ),
        "keywords": "spike increase higher change compare previous cycle delta usage rate discount 25%",
    },
]


def policy_code(entry_id: str) -> str:
    """Stable citation tag like P-elec-fac or P-tax-gst-telecom."""
    safe = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in entry_id)
    return f"P-{safe[:20]}"


def list_knowledge(bill_type: str | None = None) -> list[dict[str, Any]]:
    kind = (bill_type or "").strip().lower()
    if kind and kind != "all":
        return [
            entry for entry in KNOWLEDGE_BASE
            if entry["billType"] == kind or entry["billType"] == "other"
        ]
    return list(KNOWLEDGE_BASE)
