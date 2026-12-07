declare module "*/websites.csv" {
  import type { Website } from "@/lib/websites";

  const sites: Website[];
  export default sites;
}
