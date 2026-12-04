export type ImportTarget = "customers" | "vendors" | "items" | "sales_orders" | "purchase_orders" | "opening_stock" | "exchange_rates" | "customer_part_numbers";
export type ImportFieldType = "text" | "longtext" | "integer" | "decimal" | "money" | "percent" | "date" | "boolean" | "enum" | "email" | "phone" | "url" | "currency" | "country" | "indian_state" | "gstin" | "pan" | "ifsc" | "iec" | "hsn" | "pincode" | "uom" | "incoterm" | "reference";

export interface ImportField {
  key: string;
  label: string;
  description: string;
  type: ImportFieldType;
  required: boolean;
  synonyms: string[];
  example: string;
  level?: "header" | "line";
  scale?: number;
  min?: number;
  maxLength?: number;
  enumValues?: string[];
}

export interface ImportTargetDefinition {
  key: ImportTarget;
  label: string;
  description: string;
  duplicateKey: string;
  fields: ImportField[];
}

const f = (key: string, label: string, type: ImportFieldType, required: boolean, synonyms: string[], example: string, description = label, extra: Partial<ImportField> = {}): ImportField => ({ key, label, type, required, synonyms, example, description, ...extra });

export const IMPORT_TARGETS: ImportTargetDefinition[] = [
  { key: "customers", label: "Customers", description: "Customer master and billing contacts", duplicateKey: "GSTIN, code, or exact name", fields: [
    f("code", "Customer code", "text", false, ["customer code", "cust code", "buyer code", "account code", "party code"], "C-0001"),
    f("name", "Customer name", "text", true, ["customer", "buyer", "customer name", "buyer name", "party name", "client name"], "Acme Engineering", "Legal or trading name", { maxLength: 200 }),
    f("legal_name", "Legal name", "text", false, ["legal name", "registered name", "company legal name", "bill to name", "invoice name"], "Acme Engineering Pvt Ltd"),
    f("gstin", "GSTIN", "gstin", false, ["gstin", "gst no", "gst number", "gst registration", "gst registration number"], "24ABCDE1234F1Z5"),
    f("pan", "PAN", "pan", false, ["pan", "pan number", "income tax pan", "tax id", "permanent account number"], "ABCDE1234F"),
    f("country", "Country", "country", true, ["country", "country name", "country code", "nation", "destination country"], "IN"),
    f("state", "State", "indian_state", false, ["state", "state name", "state code", "gst state", "province"], "GJ"),
    f("phone", "Phone", "phone", false, ["phone", "telephone", "mobile", "mobile no", "contact number"], "+919900000000"),
    f("email", "Email", "email", false, ["email", "email address", "contact email", "mail id", "e mail"], "accounts@example.com"),
    f("default_currency", "Default currency", "currency", false, ["currency", "default currency", "currency code", "billing currency", "invoice currency"], "INR"),
    f("notes", "Notes", "longtext", false, ["notes", "remarks", "comments", "customer notes", "special instructions"], "Preferred dispatch on Fridays"),
  ] },
  { key: "vendors", label: "Vendors", description: "Vendor master; bank details must be entered and verified separately", duplicateKey: "GSTIN, code, or exact name", fields: [
    f("code", "Vendor code", "text", false, ["vendor code", "supplier code", "vendor id", "account code", "party code"], "V-0001"),
    f("name", "Vendor name", "text", true, ["vendor", "supplier", "vendor name", "supplier name", "party name", "company name"], "Shree Steel Works", "Supplier legal or trading name", { maxLength: 200 }),
    f("legal_name", "Legal name", "text", false, ["legal name", "registered name", "company legal name", "bill from name", "invoice name"], "Shree Steel Works Pvt Ltd"),
    f("vendor_type", "Vendor type", "enum", false, ["vendor type", "supplier type", "category", "vendor category", "supply type"], "raw_material", "Vendor classification", { enumValues: ["raw_material", "job_work", "transporter", "forwarder_cha", "packaging", "service", "other"] }),
    f("gstin", "GSTIN", "gstin", false, ["gstin", "gst no", "gst number", "gst registration", "tax registration"], "24ABCDE1234F1Z5"),
    f("pan", "PAN", "pan", false, ["pan", "pan number", "income tax pan", "tax id", "permanent account number"], "ABCDE1234F"),
    f("country", "Country", "country", true, ["country", "country name", "country code", "nation", "origin country"], "IN"),
    f("state", "State", "indian_state", false, ["state", "state name", "state code", "gst state", "province"], "GJ"),
    f("phone", "Phone", "phone", false, ["phone", "telephone", "mobile", "mobile no", "contact number"], "+919900000000"),
    f("email", "Email", "email", false, ["email", "email address", "contact email", "mail id", "e mail"], "sales@example.com"),
    f("default_currency", "Default currency", "currency", false, ["currency", "default currency", "currency code", "billing currency", "payment currency"], "INR"),
    f("notes", "Notes", "longtext", false, ["notes", "remarks", "comments", "vendor notes", "special instructions"], "Imported supplier record"),
  ] },
  { key: "items", label: "Items", description: "Item catalogue and specifications", duplicateKey: "Item code, otherwise drawing number and revision", fields: [
    f("code", "Item code", "text", false, ["item code", "part code", "material code", "sku", "item no", "part number"], "ITM-0001"),
    f("name", "Item name", "text", true, ["item", "item name", "part name", "product", "product name", "description"], "Forged flange", "Short item name", { maxLength: 200 }),
    f("description", "Description", "longtext", false, ["description", "item description", "part description", "material description", "product details"], "Forged and machined carbon steel flange"),
    f("drawing_number", "Drawing number", "text", false, ["drawing number", "drawing no", "dwg no", "drawing ref", "customer drawing"], "DWG-4001"),
    f("drawing_revision", "Drawing revision", "text", false, ["drawing revision", "revision", "rev", "drawing rev", "revision no"], "B"),
    f("material_grade", "Material grade", "text", false, ["grade", "material grade", "specification", "material spec", "steel grade"], "ASTM A105"),
    f("hsn", "HSN code", "hsn", false, ["hsn", "hsn code", "hs code", "tariff code", "commodity code"], "732690"),
    f("base_uom", "Base unit", "uom", true, ["uom", "unit", "unit of measure", "base unit", "quantity unit"], "NOS"),
    f("unit_weight_kg", "Unit weight (kg)", "decimal", false, ["unit weight", "weight per unit", "piece weight", "kg per piece", "wt per unit"], "2.350", "Weight per item in kilograms", { scale: 3, min: 0 }),
    f("track_batch", "Track heat/batch", "boolean", false, ["track batch", "batch tracked", "heat tracked", "track heat number", "batch control"], "Yes"),
  ] },
  { key: "sales_orders", label: "Sales orders", description: "Customer purchase orders with one row per line", duplicateKey: "Customer + customer PO number", fields: [
    f("customer_name", "Customer name", "reference", true, ["customer", "customer name", "buyer", "buyer name", "customer account"], "Acme Engineering", "Customer lookup by exact name, code, or GSTIN", { level: "header" }),
    f("customer_po_number", "Customer PO number", "text", true, ["po no", "po number", "buyer po", "customer po no", "order number", "purchase order number"], "4500012345", "PO number received from the customer", { level: "header", maxLength: 80 }),
    f("customer_po_date", "Customer PO date", "date", false, ["po date", "po dt", "buyer po date", "customer po date", "order reference date"], "2026-12-04", "Date shown on the customer's PO", { level: "header" }),
    f("order_date", "Order date", "date", true, ["order date", "order dt", "date", "document date", "po issue date"], "2026-12-04", "Order entry date", { level: "header" }),
    f("required_date", "Required delivery date", "date", false, ["required date", "delivery date", "due date", "need by date", "schedule date"], "2027-01-31", "Requested delivery date", { level: "header" }),
    f("currency", "Currency", "currency", false, ["currency", "currency code", "doc currency", "order currency", "po currency"], "USD", "Defaults to the company's base currency", { level: "header" }),
    f("item_description", "Item description", "text", true, ["item", "item description", "part description", "product", "material description", "description"], "Forged flange", "Line description", { level: "line", maxLength: 300 }),
    f("customer_part_number", "Customer part number", "text", false, ["part no", "part number", "customer part no", "buyer part number", "customer item code", "part code"], "AC-77", "Customer's item identifier", { level: "line", maxLength: 100 }),
    f("specification", "Specification", "longtext", false, ["spec", "specification", "grade", "drawing spec", "technical specification"], "ASTM A105", "Grade, drawing, or technical requirements", { level: "line" }),
    f("uom", "Unit of measure", "uom", true, ["uom", "unit", "unit of measure", "qty unit", "quantity unit"], "NOS", "Quantity unit", { level: "line" }),
    f("quantity", "Quantity", "decimal", true, ["qty", "quantity", "qty reqd", "order quantity", "ordered qty", "nos"], "500", "Three decimal places maximum", { level: "line", scale: 3, min: 0.001 }),
    f("unit_rate", "Unit rate", "money", false, ["rate", "unit rate", "price", "price per unit", "basic rate", "rate usd"], "12.50", "Rate per unit in document currency", { level: "line", scale: 2, min: 0 }),
    f("net_weight_kg", "Net weight (kg)", "decimal", false, ["net weight", "net wt", "net kg", "weight net", "net mass"], "1250.000", "Line net weight in kilograms", { level: "line", scale: 3, min: 0 }),
    f("gross_weight_kg", "Gross weight (kg)", "decimal", false, ["gross weight", "gross wt", "gross kg", "weight gross", "gross mass"], "1320.000", "Line gross weight in kilograms", { level: "line", scale: 3, min: 0 }),
  ] },
  { key: "purchase_orders", label: "Purchase orders", description: "Orders issued to vendors with one row per line", duplicateKey: "Vendor + vendor PO number", fields: [
    f("vendor_name", "Vendor name", "reference", true, ["vendor", "vendor name", "supplier", "supplier name", "vendor account"], "Shree Steel Works", "Vendor lookup by exact name, code, or GSTIN", { level: "header" }),
    f("vendor_po_number", "Vendor PO number", "text", true, ["vendor po", "vendor po number", "purchase order no", "po no", "order number", "supplier order no"], "NE/PO/2026-27/0001", "Number issued by Nexus", { level: "header" }),
    f("po_date", "PO date", "date", true, ["po date", "purchase order date", "order date", "document date", "issue date"], "2026-12-04", "Purchase order date", { level: "header" }),
    f("expected_date", "Expected delivery date", "date", false, ["expected date", "delivery date", "due date", "required by", "expected delivery"], "2027-01-15", "Expected delivery date", { level: "header" }),
    f("currency", "Currency", "currency", false, ["currency", "currency code", "doc currency", "po currency", "billing currency"], "INR", "Defaults to vendor/company currency", { level: "header" }),
    f("item_code", "Item code", "reference", false, ["item code", "material code", "part code", "sku", "item no"], "ITM-0001", "Item lookup", { level: "line" }),
    f("description", "Description", "text", true, ["item", "description", "item description", "material", "part description"], "Round bar", "Line description", { level: "line" }),
    f("uom", "Unit of measure", "uom", true, ["uom", "unit", "unit of measure", "qty unit", "quantity unit"], "KGS", "Quantity unit", { level: "line" }),
    f("quantity", "Quantity", "decimal", true, ["qty", "quantity", "qty ordered", "order quantity", "ordered qty"], "1000", "Three decimal places maximum", { level: "line", scale: 3, min: 0.001 }),
    f("unit_rate", "Unit rate", "money", true, ["rate", "unit rate", "price", "price per unit", "basic rate"], "75.00", "Rate per unit", { level: "line", scale: 2, min: 0 }),
  ] },
  { key: "opening_stock", label: "Opening stock", description: "Opening balances; imports create adjustments pending approval", duplicateKey: "Item + location + heat/batch", fields: [
    f("item_code", "Item code", "reference", true, ["item code", "material code", "part code", "sku", "item no"], "ITM-0001"),
    f("location_code", "Location code", "reference", true, ["location", "location code", "warehouse", "store", "bin code"], "MAIN"),
    f("batch_heat_number", "Heat/batch number", "text", false, ["heat no", "heat number", "batch", "batch no", "lot number"], "H-26001"),
    f("quantity", "Quantity", "decimal", true, ["qty", "quantity", "opening qty", "stock quantity", "balance qty"], "100", "Must be positive", { scale: 3, min: 0.001 }),
    f("uom", "Unit of measure", "uom", true, ["uom", "unit", "unit of measure", "qty unit", "stock unit"], "NOS"),
    f("unit_cost", "Unit cost", "money", false, ["cost", "unit cost", "valuation rate", "stock rate", "cost per unit"], "45.00", "Cost in currency minor units at commit", { scale: 2, min: 0 }),
    f("currency", "Currency", "currency", false, ["currency", "currency code", "cost currency", "valuation currency", "base currency"], "INR"),
  ] },
  { key: "exchange_rates", label: "Exchange rates", description: "Official/manual exchange rates, not indicative market rates", duplicateKey: "Currency + date + rate type", fields: [
    f("currency", "Currency", "currency", true, ["currency", "currency code", "ccy", "foreign currency", "quote currency"], "USD"),
    f("rate_date", "Rate date", "date", true, ["date", "rate date", "effective date", "valid from", "publication date"], "2026-12-04"),
    f("rate_to_inr", "Rate to INR", "decimal", true, ["rate", "rate to inr", "exchange rate", "conversion rate", "customs rate"], "84.735000", "1 unit of foreign currency = X INR", { scale: 6, min: 0.000001 }),
    f("rate_type", "Rate type", "enum", true, ["rate type", "rate source type", "category", "rate basis", "source type"], "customs_export", "Official rate category", { enumValues: ["customs_export", "customs_import", "rbi_reference", "bank", "manual"] }),
    f("source", "Source", "text", false, ["source", "provider", "reference", "rate source", "publication"], "Customs notification"),
  ] },
  { key: "customer_part_numbers", label: "Customer part numbers", description: "Customer-to-item identifier cross references", duplicateKey: "Customer + customer part number", fields: [
    f("customer_name", "Customer", "reference", true, ["customer", "customer name", "buyer", "buyer name", "account name"], "Acme Engineering"),
    f("customer_part_number", "Customer part number", "text", true, ["part no", "part number", "customer part number", "buyer item code", "customer item code"], "AC-77"),
    f("item_code", "Nexus item code", "reference", true, ["item code", "nexus item", "material code", "part code", "our item code"], "ITM-0001"),
    f("last_price", "Last agreed price", "money", false, ["price", "last price", "unit price", "agreed rate", "last rate"], "25.50", "Price in the selected currency", { scale: 2, min: 0 }),
    f("currency", "Currency", "currency", false, ["currency", "currency code", "price currency", "billing currency", "doc currency"], "USD"),
  ] },
];

export function getImportTarget(target: string): ImportTargetDefinition | undefined {
  return IMPORT_TARGETS.find((entry) => entry.key === target);
}
