export interface Site {
  id: string;
  name: string;
  domain: string | null;
  created_at: string;
}

export interface AnalyticsData {
  total_page_views: number;
  unique_visitors: number;
  unique_countries: number;
  average_duration: number;
  pages_per_visit: number;
  bounce_rate: number;
}
