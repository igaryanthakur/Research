"""Exception list: well-known domains reported as benign with risk 0 without calling the model.

A domain also covers its subdomains (google.com covers www.google.com and mail.google.com).
The V3 engine itself is unchanged; only the /analyze route checks this list.
"""
from __future__ import annotations

from urllib.parse import urlsplit

EXCEPTION_DOMAINS: tuple[str, ...] = (
    # Search & portals
    "google.com", "bing.com", "yahoo.com", "rediff.com",
    # AI assistants
    "chatgpt.com", "claude.ai", "gemini.google.com",
    # Social media, messaging & community
    "instagram.com", "facebook.com", "whatsapp.com", "x.com", "pinterest.com",
    "linkedin.com", "reddit.com", "quora.com",
    # Streaming, music & entertainment
    "youtube.com", "netflix.com", "primevideo.com", "hotstar.com", "jiocinema.com",
    "sonyliv.com", "zee5.com", "mxplayer.in", "spotify.com", "jiosaavn.com", "gaana.com",
    "imdb.com", "bookmyshow.com",
    # News & media
    "indiatimes.com", "ndtv.com", "aajtak.in", "lokmat.com", "oneindia.com", "bhaskar.com",
    "indianexpress.com", "hindustantimes.com", "thehindu.com", "news18.com",
    # Sports
    "cricbuzz.com", "espncricinfo.com",
    # Tech, productivity & developer tools
    "microsoft.com", "cloud.microsoft", "live.com", "apple.com", "github.com", "canva.com",
    "zoom.us", "speedtest.net", "truecaller.com",
    # Finance, banking & payments
    "moneycontrol.com", "groww.in", "zerodha.com", "bajajfinserv.in", "sbicard.com",
    "onlinesbi.sbi", "hdfcbank.com", "icicibank.com", "axisbank.com", "kotak.com",
    "billdesk.com", "rbi.org.in", "paytm.com", "phonepe.com",
    # E-commerce, food & classifieds
    "amazon.in", "flipkart.com", "meesho.com", "myntra.com", "ajio.com", "indiamart.com",
    "olx.in", "zomato.com", "swiggy.com", "blinkit.com",
    # Travel
    "irctc.co.in", "makemytrip.com",
    # Reference & academic
    "wikipedia.org", "britannica.com", "merriam-webster.com", "wikihow.com",
    "sciencedirect.com", "researchgate.net", "archive.org", "rekhta.org", "zaubacorp.com",
    "stackoverflow.com", "geeksforgeeks.org", "w3schools.com",
    # Education & exam prep
    "testbook.com", "pw.live", "unacademy.com", "byjus.com",
    # Government
    "nta.nic.in", "india.gov.in", "uidai.gov.in", "incometax.gov.in", "epfindia.gov.in",
    "digilocker.gov.in", "parivahan.gov.in",
    # Jobs
    "naukri.com", "indeed.com",
)


def exception_host(raw: str) -> str | None:
    """The URL's host (without www.) when it is an exception domain or a subdomain of one."""
    s = str(raw).strip()
    if not s:
        return None
    if "://" not in s:
        s = f"http://{s}"
    try:
        parts = urlsplit(s)
        if parts.scheme.lower() not in ("http", "https"):
            return None
        host = (parts.hostname or "").lower().rstrip(".")
    except ValueError:
        return None
    if any(host == d or host.endswith(f".{d}") for d in EXCEPTION_DOMAINS):
        return host.removeprefix("www.")
    return None
