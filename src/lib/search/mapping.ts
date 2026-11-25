export const defaultIndex = "postings";

export const indexBody = {
  settings: {
    number_of_shards: 1,
    number_of_replicas: 0,
    analysis: {
      normalizer: {
        lowercase: { type: "custom", filter: ["lowercase"] },
      },
    },
  },
  mappings: {
    dynamic: "strict",
    properties: {
      id: { type: "keyword" },
      title: { type: "text" },
      company: { type: "keyword" },
      location: { type: "text" },
      remote_policy: { type: "keyword" },
      seniority: { type: "keyword" },
      salary_min: { type: "long" },
      salary_max: { type: "long" },
      currency: { type: "keyword" },
      skills: { type: "keyword", normalizer: "lowercase", fields: { text: { type: "text" } } },
      years_experience: { type: "integer" },
      posted_date: { type: "date", format: "strict_date" },
      source: { type: "keyword" },
      url: { type: "keyword", index: false, doc_values: false },
      description: { type: "text" },
    },
  },
} as const;
