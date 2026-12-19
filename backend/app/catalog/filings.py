"""Verified investor-relations links. Document coverage is curated."""

FILINGS: dict[str, list[dict[str, str]]] = {
    "TCS": [
        {
            "title": "Q2 FY2027 consolidated financial statements",
            "kind": "Quarterly results",
            "period": "2026-09-30",
            "url": "https://www.tcs.com/content/dam/tcs/investor-relations/financial-statements/"
                   "2026-27/q2/IFRS/Extracts%20from%20Consolidated%2C%20Unaudited%20-%20INR.pdf",
        },
        {
            "title": "FY2026 annual report",
            "kind": "Annual report",
            "period": "2026-03-31",
            "url": "https://www.tcs.com/content/dam/tcs/investor-relations/financial-statements/"
                   "2025-26/ar/annual-report-2025-2026.pdf",
        },
    ],
    "INFY": [
        {
            "title": "Q2 FY2027 audited financial results",
            "kind": "Quarterly results",
            "period": "2026-09-30",
            "url": "https://www.infosys.com/investors/reports-filings/quarterly-results/"
                   "2026-2027/q2/documents/q2-and-h1-fy27-financial-results-auditorsreports.pdf",
        },
    ],
    "RELIANCE": [
        {
            "title": "Q2 FY2027 consolidated financial results",
            "kind": "Quarterly results",
            "period": "2026-09-30",
            "url": "https://www.ril.com/sites/default/files/2026-10/30102026_Media%20Release_"
                   "RIL_Q2_FY2026-27_Financial_and_Operational_Performance.pdf#page=23",
        },
        {
            "title": "Q2 FY2027 analyst presentation",
            "kind": "Investor presentation",
            "period": "2026-09-30",
            "url": "https://www.ril.com/sites/default/files/2026-10/"
                   "RIL-2Q_FY27_Analyst_Presentation_30Oct26.pdf",
        },
    ],
}

INVESTOR_REPORTS = {
    "TCS": "https://www.tcs.com/investor-relations/financial-statements",
    "INFY": "https://www.infosys.com/investors/reports-filings.html",
    "RELIANCE": "https://www.ril.com/investors/financial-reporting",
}

EXCHANGE_REPORTS = "https://www.nseindia.in/companies-listing/corporate-integrated-filing"


def matching_quarter_filing(symbol: str, period: str) -> dict[str, str] | None:
    return next(
        (
            item for item in FILINGS.get(symbol, [])
            if item["kind"] == "Quarterly results" and item["period"] == period
        ),
        None,
    )
