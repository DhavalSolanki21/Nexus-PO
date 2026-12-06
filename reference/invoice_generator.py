"""
Nexus Engitech - Export Invoice PDF generator (vector PDF, A4, 1 page)

Usage (command line):
    python invoice_generator.py sample_invoice.json output.pdf

Usage (inside a website backend):
    from invoice_generator import generate_invoice
    generate_invoice(data_dict, "/path/to/invoice.pdf")          # to a file
    pdf_bytes = generate_invoice(data_dict)                      # or get bytes (returns bytes when no path given)

Requires:  pip install reportlab svglib
Fonts:     uses Liberation Sans if found (see FONT_DIRS), else falls back to Helvetica.
"""
import io
import json
import os
import sys

from reportlab.graphics import renderPDF
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from svglib.svglib import svg2rlg

HERE = os.path.dirname(os.path.abspath(__file__))
LOGO_SVG = os.path.join(HERE, "NEXUS_ENGITECH.svg")

# ----------------------------------------------------------------- company (fixed)
COMPANY = {
    "name": "Nexus Engitech",
    "address": [
        "Shed No. 3, Plot No. 5, Balaji Industrial Zone B,",
        "Ganga Forging Gate Road, Shapar-Veraval,",
        "Gujarat - 360026 (India)",
    ],
    "phone": "+91 9909997045",
    "emails": ["info-de@nexusengitech.com", "vaibhav@nexusengitech.com"],
    "website": "www.nexusengitech.com",
    "germany_office": "Unterschlei\u00dfheim, Bayern, Deutschland",
}
NAVY = (0x28 / 255, 0x27 / 255, 0x65 / 255)

# ----------------------------------------------------------------- fonts
FONT_DIRS = [
    os.path.join(HERE, "fonts"),                       # put LiberationSans-*.ttf here to bundle them
    "/usr/share/fonts/truetype/liberation/",           # Linux
    "/usr/share/fonts/liberation/",
    "C:/Windows/Fonts/",                               # Windows (Arial)
    "/Library/Fonts/",                                 # macOS
]


def _register_fonts():
    sets = [
        ("LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf", "LiberationSans-Italic.ttf"),
        ("arial.ttf", "arialbd.ttf", "ariali.ttf"),
    ]
    for d in FONT_DIRS:
        for r, b, i in sets:
            if all(os.path.exists(os.path.join(d, f)) for f in (r, b, i)):
                pdfmetrics.registerFont(TTFont("NX-R", os.path.join(d, r)))
                pdfmetrics.registerFont(TTFont("NX-B", os.path.join(d, b)))
                pdfmetrics.registerFont(TTFont("NX-I", os.path.join(d, i)))
                return "NX-R", "NX-B", "NX-I"
    return "Helvetica", "Helvetica-Bold", "Helvetica-Oblique"


# ----------------------------------------------------------------- amount in words
_ONES = ("Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen "
         "Fifteen Sixteen Seventeen Eighteen Nineteen").split()
_TENS = "_ _ Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split()


def _below_1000(n):
    out = []
    if n >= 100:
        out.append(_ONES[n // 100] + " Hundred")
        n %= 100
    if n >= 20:
        out.append(_TENS[n // 10] + ("-" + _ONES[n % 10] if n % 10 else ""))
    elif n > 0:
        out.append(_ONES[n])
    return " ".join(out)


def number_to_words(n):
    if n == 0:
        return "Zero"
    parts = []
    for div, name in ((1_000_000_000, "Billion"), (1_000_000, "Million"), (1_000, "Thousand")):
        if n >= div:
            parts.append(_below_1000(n // div) + " " + name)
            n %= div
    if n:
        parts.append(_below_1000(n))
    return " ".join(parts)


def amount_in_words(amount, major="Euro", minor="Cents"):
    total_cents = int(round(amount * 100))
    whole, cents = divmod(total_cents, 100)
    s = f"{major} {number_to_words(whole)}"
    if cents:
        s += f" and {number_to_words(cents)} {minor}"
    return s + " Only"


def _fmt(v, dec=2):
    return f"{v:,.{dec}f}"


# ----------------------------------------------------------------- main
def generate_invoice(data, out_path=None):
    """data: dict (see sample_invoice.json). Returns bytes if out_path is None, else writes the file."""
    R, B, I = _register_fonts()
    W, H = A4
    X0, X1 = 28, W - 28
    TOP, BOT = 28, H - 28
    SPLIT = 318
    STRIP = X0 + 16
    LW = 0.7
    cur = data.get("currency_symbol", "\u20ac")

    buf = io.BytesIO() if out_path is None else None
    c = canvas.Canvas(buf if buf else out_path, pagesize=A4)
    c.setTitle(f"Export Invoice {data.get('invoice_no', '')} - {COMPANY['name']}")
    c.setAuthor(COMPANY["name"])
    c.setLineWidth(LW)

    def Y(t):
        return H - t

    def hline(t, xa=X0, xb=X1):
        c.line(xa, Y(t), xb, Y(t))

    def vline(x, ta, tb):
        c.line(x, Y(ta), x, Y(tb))

    def text(x, t, s, font=R, size=7.5, align="l", color=(0, 0, 0)):
        c.setFillColorRGB(*color)
        c.setFont(font, size)
        {"l": c.drawString, "c": c.drawCentredString, "r": c.drawRightString}[align](x, Y(t), str(s))
        c.setFillColorRGB(0, 0, 0)

    def vertical_label(t0, t1, label):
        c.saveState()
        c.translate(X0 + 11, Y((t0 + t1) / 2))
        c.rotate(90)
        c.setFont(R, 7.5)
        c.drawCentredString(0, -2.5, label)
        c.restoreState()

    def cell_label(xa, xb, ta, tb, label, value=None):
        cy = (ta + tb) / 2
        if value:
            text((xa + xb) / 2, cy - 1, label, size=7.5, align="c")
            text((xa + xb) / 2, cy + 10, value, B, 8, "c")
        else:
            text((xa + xb) / 2, cy + 2.5, label, size=8, align="c")

    def wrap(s, font, size, width):
        return simpleSplit(str(s), font, size, width)

    # frame + title
    c.rect(X0, Y(BOT), X1 - X0, BOT - TOP)
    text((X0 + X1) / 2, TOP + 15, "EXPORT INVOICE", B, 12, "c")
    t = TOP + 22
    hline(t)

    # ---- exporter block
    EXP_B = t + 100
    vline(STRIP, t, EXP_B)
    vertical_label(t, EXP_B, "Exporter")
    d = svg2rlg(LOGO_SVG)
    lw = 94
    sc = lw / d.width
    d.scale(sc, sc)
    d.width *= sc
    d.height *= sc
    renderPDF.draw(d, c, STRIP + 6, Y(t + (EXP_B - t + d.height) / 2 - 4))  # vector logo
    tx = STRIP + 6 + lw + 10
    text(tx, t + 15, COMPANY["name"], B, 10.5, color=NAVY)
    yy = t + 27
    for ln in COMPANY["address"][:2]:
        text(tx, yy, ln, size=7.2)
        yy += 9
    text(tx, yy, COMPANY["address"][2], size=7.2)
    text(tx, t + 56, f"Tel : {COMPANY['phone']}", size=7.2)
    text(tx, t + 65, COMPANY["emails"][0], size=7.2)
    text(tx, t + 74, COMPANY["emails"][1], size=7.2)
    text(tx, t + 83, COMPANY["website"], size=7.2)
    text(tx, t + 93, f"GSTIN : {data.get('gstin', '') or '______________________'}", B, 7.2)

    vline(SPLIT, t, EXP_B)
    vline(X1 - 112, t, t + 36)
    hline(t + 36, SPLIT, X1)
    text(SPLIT + 4, t + 11, "Invoice No.", size=7.5)
    text(SPLIT + 52, t + 11, ":", B, 7.5)
    text(SPLIT + 58, t + 11, data.get("invoice_no", ""), B, 7.5)
    text(SPLIT + 4, t + 24, "Date", size=7.5)
    text(SPLIT + 52, t + 24, ":", B, 7.5)
    text(SPLIT + 58, t + 24, data.get("date", ""), B, 7.5)
    text(X1 - 108, t + 11, "Exporter's", size=7.5)
    text(X1 - 108, t + 24, "Ref. No.   :", size=7.5)
    text(X1 - 64, t + 24, data.get("exporter_ref", ""), size=7.5)
    text(SPLIT + 4, t + 49, "Other", size=7.5)
    text(SPLIT + 4, t + 59, "Reference(s) :", size=7.5)
    for i, (lab, key, bold) in enumerate([
        ("IEC No.", "iec_no", True), ("CEC No.", "cec_no", True),
        ("Udyog Reg. No.", "udyog_reg_no", False), ("LUT / ARN No.", "lut_arn_no", False),
    ]):
        yv = t + 49 + i * 13
        text(SPLIT + 70, yv, lab, B if bold else R, 7.5)
        text(SPLIT + 134, yv, ":", B, 7.5)
        text(SPLIT + 141, yv, data.get(key, ""), size=7.5)

    t = EXP_B
    hline(t)

    # ---- consignee / buyer
    CON_B = t + 92
    vline(STRIP, t, CON_B)
    vertical_label(t, CON_B, "Consignee")
    vline(SPLIT, t, CON_B)
    yy = t + 11
    for ln in data.get("consignee", [])[:8]:
        text(STRIP + 6, yy, ln, B if yy == t + 11 else R, 7.5)
        yy += 10
    text(SPLIT + 4, t + 11, "Buyer (if other than consignee) :", size=7.5)
    yy = t + 22
    for ln in data.get("buyer", [])[:7]:
        text(SPLIT + 4, yy, ln, size=7.5)
        yy += 10
    t = CON_B
    hline(t)

    # ---- shipping grid
    R1, R2, R3 = t + 30, t + 60, t + 90
    Q1 = X0 + (SPLIT - X0) / 2
    RM = SPLIT + (X1 - SPLIT) / 2
    vline(Q1, t, R3)
    vline(SPLIT, t, R3)
    vline(RM, t, R1)
    cell_label(X0, Q1, t, R1, "Pre-Carriage By", data.get("pre_carriage_by"))
    cell_label(Q1, SPLIT, t, R1, "Place of Receipt by Pre-Carrier", data.get("place_of_receipt"))
    cell_label(SPLIT, RM, t, R1, "Country of Origin of Goods", data.get("country_of_origin", "INDIA"))
    cell_label(RM, X1, t, R1, "Country of Final Destination", data.get("country_of_final_destination"))
    hline(R1)
    cell_label(X0, Q1, R1, R2, "Vessel / Flight No.", data.get("vessel_flight_no"))
    cell_label(Q1, SPLIT, R1, R2, "Port of Loading", data.get("port_of_loading"))
    text(SPLIT + 4, R1 + 11, "Terms of Delivery & Payment :", size=7.5)
    text(SPLIT + 4, R1 + 22, data.get("terms_of_delivery", ""), B, 7.5)
    hline(R2, X0, SPLIT)
    cell_label(X0, Q1, R2, R3, "Port of Discharge", data.get("port_of_discharge"))
    cell_label(Q1, SPLIT, R2, R3, "Final Destination", data.get("final_destination"))
    text((SPLIT + X1) / 2, R2 + 8, data.get("payment_terms", "DAYS FROM THE DATE OF INVOICE"), B, 7.5, "c")
    t = R3
    hline(t)

    # ---- goods table
    CX = [X0, 115, 358, 400, 446, 500, X1]
    HDR_B = t + 28
    GOODS_B = BOT - 178
    hline(HDR_B)
    for x in CX[1:-1]:
        vline(x, t, GOODS_B)
    mid = lambda a, b: (CX[a] + CX[b]) / 2
    text(mid(0, 1), t + 11, "Marks & Nos. /", size=7.5, align="c")
    text(mid(0, 1), t + 21, "Contract No.", size=7.5, align="c")
    text(mid(1, 2), t + 16.5, "Description of Goods", size=8, align="c")
    text(mid(2, 3), t + 11, "Quantity", size=7, align="c")
    text(mid(2, 3), t + 21, "(in Nos.)", size=7, align="c")
    text(mid(3, 4), t + 11, "Weight", size=7, align="c")
    text(mid(3, 4), t + 21, "(Kgs.)", size=7, align="c")
    text(mid(4, 5), t + 11, "Rate", size=7, align="c")
    text(mid(4, 5), t + 21, f"{cur} (Ex-Works)", B, 6, "c")
    text(mid(5, 6), t + 11, "Amount", size=7, align="c")
    text(mid(5, 6), t + 21, f"{cur} (Ex-Works)", B, 6, "c")

    dx = CX[1] + 5
    text(dx, HDR_B + 12, data.get("goods_heading", "CAST, FORGED & PRECISION MACHINED COMPONENTS"), B, 7.5)
    text(dx, HDR_B + 22, f"(H.S. CODE NO. {data.get('hs_code') or '______________'} )", B, 7.5)

    # line items (auto-calculated amounts)
    y = HDR_B + 38
    limit = GOODS_B - 70
    tot_qty = tot_wt = tot_amt = 0.0
    for it in data.get("items", []):
        qty = float(it.get("qty", 0))
        wt = float(it.get("weight", 0))
        rate = float(it.get("rate", 0))
        amt = round(qty * rate, 2)
        tot_qty += qty
        tot_wt += wt
        tot_amt += amt
        lines = wrap(it.get("description", ""), R, 7.2, CX[2] - dx - 4)
        mlines = wrap(it.get("marks", ""), R, 7, CX[1] - CX[0] - 8) if it.get("marks") else []
        need = max(len(lines), len(mlines), 1) * 9 + 4
        if y + need > limit:
            raise ValueError("Too many / too long line items for a single-page invoice")
        text(CX[0] + 4, y, "", size=7)
        for k, ln in enumerate(mlines):
            text(CX[0] + 4, y + k * 9, ln, size=7)
        for k, ln in enumerate(lines):
            text(dx, y + k * 9, ln, size=7.2)
        text(CX[3] - 4, y, _fmt(qty, 0 if qty == int(qty) else 2), size=7.2, align="r")
        text(CX[4] - 4, y, _fmt(wt, 3) if wt else "", size=7.2, align="r")
        text(CX[5] - 4, y, _fmt(rate, 2), size=7.2, align="r")
        text(CX[6] - 4, y, _fmt(amt, 2), size=7.2, align="r")
        y += need

    # notes at bottom of description column
    nb = GOODS_B - 62
    text(dx, nb, data.get("tax_note", "IGST PAID  /  EXPORT UNDER LUT (strike out whichever is not applicable)"), size=6.6)
    exp_name = data.get("declaration_exporter_name", "") or "____________________"
    exp_iec = data.get("iec_no", "") or "______________"
    text(dx, nb + 12, f"The Exporter {exp_name} (IEC No. {exp_iec}),", size=6.6)
    for i, ln in enumerate([
        "of the products covered by this document declared that, except where",
        "otherwise clearly indicated, these products are of INDIAN preferential origin,",
        "according to rules of origin of the Generalized System of Preferences",
        "of the European Union and that the origin criterion met is \u201cP\u201d.",
    ]):
        text(dx, nb + 22 + i * 9.5, ln, size=6.6)
    hline(GOODS_B)

    # totals row
    TOT_B = GOODS_B + 18
    for x in CX[2:6]:
        vline(x, GOODS_B, TOT_B)
    vline(CX[1], GOODS_B, TOT_B)
    text(X0 + 4, GOODS_B + 12, f"Net Wt. :  {data.get('net_wt', '')}", size=7.5)
    text(CX[1] + 4, GOODS_B + 12, f"Gross Wt. :  {data.get('gross_wt', '')}", size=7.5)
    text(CX[2] - 4, GOODS_B + 12, "TOTAL", B, 7.2, "r")
    if data.get("items"):
        text(CX[3] - 4, GOODS_B + 12, _fmt(tot_qty, 0 if tot_qty == int(tot_qty) else 2), B, 7.2, "r")
        text(CX[4] - 4, GOODS_B + 12, _fmt(tot_wt, 3) if tot_wt else "", B, 7.2, "r")
        text(CX[6] - 4, GOODS_B + 12, _fmt(tot_amt, 2), B, 7.2, "r")
    hline(TOT_B)

    # cases / words
    CS_B = TOT_B + 40
    text(X0 + 4, TOT_B + 12, f"No. of Cases / Box :  {data.get('cases', '')}", size=7.5)
    text(X0 + 4, TOT_B + 24, f"Size :  {data.get('size', '')}", size=7.5)
    hline(CS_B)
    AW_B = CS_B + 22
    words = amount_in_words(tot_amt) if data.get("items") else ""
    text(X0 + 4, CS_B + 13, f"Amount (in word) :  {words}", size=7.5)
    hline(AW_B)

    # declaration / signatory
    text(X0 + 4, AW_B + 13, "We declare that this Invoice shown the actual price of the goods", size=7.2)
    text(X0 + 4, AW_B + 22, "described and that all particulars are true and correct.", size=7.2)
    nm = COMPANY["name"]
    nw = c.stringWidth(nm, B, 7.5)
    text(X1 - 4, AW_B + 13, nm, B, 7.5, "r", color=NAVY)
    text(X1 - 4 - nw - 3, AW_B + 13, "For,", R, 7.5, "r")
    text(X1 - 4, BOT - 16, "Authorised Signatory", size=7.5, align="r")
    text(X0 + 4, BOT - 16, f"Germany office: {COMPANY['germany_office']}  |  {COMPANY['website']}", I, 6.4, color=NAVY)
    c.setFont(I, 6.5)
    c.drawRightString(X1, Y(BOT) - 10, "Page 1 of 1")

    c.showPage()
    c.save()
    return buf.getvalue() if buf else out_path


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("usage: python invoice_generator.py data.json output.pdf")
        sys.exit(1)
    with open(sys.argv[1], encoding="utf-8") as f:
        generate_invoice(json.load(f), sys.argv[2])
    print("Saved", sys.argv[2])
