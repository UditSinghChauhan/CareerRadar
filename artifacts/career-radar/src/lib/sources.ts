/** What students call each place a job comes from. */
export const SOURCE_LABELS: Record<string, string> = {
  adzuna: "Adzuna",
  arbeitnow: "Arbeitnow",
  ashby: "Ashby",
  greenhouse: "Greenhouse",
  internshala: "Internshala",
  jobicy: "Jobicy",
  jsearch: "JSearch",
  lever: "Lever",
  linkedin: "LinkedIn",
  manual: "Capture",
  naukri: "Naukri",
  remoteok: "Remote OK",
  remotive: "Remotive",
  smartrecruiters: "SmartRecruiters",
  unstop: "Unstop",
  wellfound: "Wellfound",
  workday: "Workday",
};

/** The ones CareerRadar syncs, plus Capture; the rest forbid it. */
export const FILTERABLE_SOURCES = [
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "adzuna",
  "jsearch",
  "remotive",
  "remoteok",
  "jobicy",
  "arbeitnow",
  "manual",
];
