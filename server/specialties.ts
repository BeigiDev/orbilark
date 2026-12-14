// Cross-cutting specializations keep the established category taxonomy and saved searches intact.
// Classify by the advertised deliverable or role, never generic skills buried in boilerplate.
const rules: [string, RegExp][] = [
  [
    'Data labeling & AI evaluation',
    /\b(annotat\w*|label(?:ing|ling|er)|ai (?:train\w*|evaluat\w*|tutor|rater|reviewer)|rlhf|data rater|search quality|prompt writ\w*)\b/i,
  ],
  ['Analytics engineering', /\b(analytics engineer\w*|dbt|data model(?:ing|ler|er))\b/i],
  [
    'Data engineering',
    /\b(data (?:platform|architect\w*|engineer\w*|infrastructure|pipelines?|warehouse|integration)|etl|big data|spark engineer|streaming engineer)\b/i,
  ],
  [
    'Business intelligence',
    /\b(bi|business intelligence|power ?bi|tableau|looker|data visuali[sz]ation|dashboards?)\b/i,
  ],
  [
    'Data science & statistics',
    /\b(data scien\w*|statistic\w*|biostatistic\w*|econometri\w*|applied scientist|quantitative research\w*)\b/i,
  ],
  [
    'MLOps & AI infrastructure',
    /\b(mlops|llmops|ml infra\w*|ai infra\w*|inference|model serving|ml platform|gpu kernel\w*)\b/i,
  ],
  [
    'Generative AI & LLMs',
    /\b(gen ?ai|generative ai|ai agents?|agentic|llms?|large language models?|rag|prompt engineer\w*|chatgpt|langchain)\b/i,
  ],
  [
    'Machine learning & AI',
    /\b(machine learning|artificial intelligence|ai|ml|deep learning|computer vision|nlp|natural language processing|robotics)\b/i,
  ],
  [
    'Product & growth analytics',
    /\b(product|growth|marketing|web|digital|customer|revenue|sales|crm) (?:data )?(?:analys\w*|analytics|insights?)\b/i,
  ],
  [
    'Business & systems analysis',
    /\b(business|systems?|process|operations?|functional) (?:systems? )?analy\w+\b/i,
  ],
  [
    'Financial & risk analysis',
    /\b(finan\w*|risk|credit|investment|equity|fraud|pricing) (?:data )?anal\w*|fp&a|quant analyst/i,
  ],
  [
    'Data quality & governance',
    /\b(data (?:quality|governance|management|steward\w*|protection|privacy|integrity)|master data)\b/i,
  ],
  [
    'Data analysis',
    /\b(data analys\w*|analytics|analysts?|insights?|excel|spreadsheets?|sql|reporting)\b/i,
  ],
  ['Research', /\b(research\w*|scientists?|postdoc\w*)\b/i],
  [
    'Game development',
    /\b(unity|unreal|gameplay|game (?:developer|engineer|programmer|development)|godot)\b/i,
  ],
  [
    '3D, animation & VFX',
    /\b(3d|vfx|fx artist|animat\w*|rigg\w*|motion (?:graphics|design)|character art\w*|technical artist|blender|environment artist)\b/i,
  ],
  [
    'Illustration & concept art',
    /\b(illustrat\w*|concept art\w*|2d|storyboard\w*|comics?|manga|drawing|artist)\b/i,
  ],
  ['UX & product design', /\b(ux|ui|product design\w*|user experience|interaction design\w*|figma)\b/i],
  ['Brand & graphic design', /\b(logo\w*|graphic\w*|brand\w*|identity|visual design\w*|packaging)\b/i],
  [
    'Film, sound & photography',
    /\b(videos?|film\w*|photograph\w*|music\w*|audio|podcasts?|sound|voice ?over)\b/i,
  ],
  [
    'Web & mobile',
    /\b(web\w*|mobile|ios|android|react|flutter|front[- ]?end|full[- ]?stack|wordpress|shopify)\b/i,
  ],
  ['Infrastructure & cloud', /\b(infrastructure|devops|cloud|sre|reliability|kubernetes|aws|azure)\b/i],
  ['Backend & platforms', /\b(back[- ]?end|api|platform|distributed systems|database)\b/i],
  ['Automation & no-code', /\b(automation|no[- ]?code|low[- ]?code|n8n|zapier)\b/i],
  ['Quality assurance', /\b(quality assurance|qa|test automation|tester|test engineer)\b/i],
  [
    'Writing & localization',
    /\b(copywrit\w*|writ\w*|translat\w*|locali[sz]\w*|editor\w*|proofread\w*)\b/i,
  ],
  [
    'Climate & environment',
    /\b(climate|environmental|sustainabil\w*|renewable|agriculture|agronom\w*)\b/i,
  ],
  [
    'Architecture & built environment',
    /\b(construction|interior design|architectural|autocad|urban planning|civil engineer)\b/i,
  ],
]
export const specialtyNames = [...rules.map(([name]) => name), 'Other']
const memo = new Map<string, string>()
export function specialty(title: string) {
  const hit = memo.get(title)
  if (hit) return hit
  if (memo.size >= 50000) memo.clear()

  const name = rules.find(([, pattern]) => pattern.test(title))?.[0] ?? 'Other'
  memo.set(title, name)
  return name
}
