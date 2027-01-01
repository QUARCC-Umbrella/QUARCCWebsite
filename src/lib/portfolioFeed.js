// Written by the live pipeline in quant-fund after each US close. Set
// PUBLIC_PAPER_FUND_API_BASE to read from a running live API instead.
const FEED_URL = "https://quarcc-live-feed.s3.us-east-1.amazonaws.com/portfolios.json";

export function portfolioFeedUrl() {
  const configured = import.meta.env.PUBLIC_PAPER_FUND_API_BASE;
  return configured ? `${configured.replace(/\/$/, "")}/portfolios` : FEED_URL;
}
