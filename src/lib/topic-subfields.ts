/**
 * Representative major sub-fields across every one of AcademiTok's 27 broad
 * topics.
 *
 * Normal on-demand paging pulls the top-cited works of a whole broad topic
 * (where one dominant area such as LLMs or CRISPR can crowd out the rest of
 * the field). These sub-fields sample 3 to 5 major areas inside each broad
 * topic using verified OpenAlex subfield or topic IDs, so the pool holds
 * balanced variety across all 27 topics and surfaces crisp sub-tags in
 * Filters.
 */

import type { Topic } from "@/api/paper-schema"

/** One major sub-field inside a broad navigation topic. */
export type TopicSubfield = {
  /** Stable slug naming this sub-field (e.g. `cybersecurity`, `oncology`). */
  readonly id: string
  /** Broad navigation topic this sub-field belongs to. */
  readonly topic: Topic
  /** Specific non-topic tag guaranteed on papers ingested from this sub-field. */
  readonly tag: string
  /** OpenAlex filter clause (`primary_topic.subfield.id:...` or `primary_topic.id:...`). */
  readonly filter: string
  /** Default number of papers to ensure in the pool for this sub-field. */
  readonly target: number
}

/**
 * Default paper target per sub-field. Larger broad topics carry 4 or 5
 * sub-fields (400 to 500 papers) and narrower ones carry 3 (300 papers),
 * keeping every sub-field balanced relative to the size of its parent topic.
 */
export const defaultSubfieldTarget = 100

/**
 * Core Computer Science cybersecurity topics in the OpenAlex taxonomy:
 * Network Security and Intrusion Detection (T10400), Information and Cyber
 * Security (T10734), Cryptography and Data Security (T10237), Cryptographic
 * Implementations and Security (T10951), Advanced Authentication Protocols
 * Security (T11504), Security and Verification in Computing (T11424),
 * Advanced Malware Detection Techniques (T11241), Cybersecurity and
 * Information Systems (T13983), Web Application Security Vulnerabilities
 * (T12479), Smart Grid Security and Resilience (T10917) and Security in
 * Wireless Sensor Networks (T11498).
 */
export const cybersecurityTopicIds = [
  "T10400",
  "T10734",
  "T10237",
  "T10951",
  "T11504",
  "T11424",
  "T11241",
  "T13983",
  "T12479",
  "T10917",
  "T11498",
] as const

const subfield = (
  id: string,
  topic: Topic,
  tag: string,
  filter: string,
  target = defaultSubfieldTarget,
): TopicSubfield => ({ id, topic, tag, filter, target })

/**
 * Major sub-fields spanning all 27 broad topics (3 to 5 areas per topic).
 * Every tag is a specific sub-area that never overlaps a broad topic name.
 */
export const topicSubfields: ReadonlyArray<TopicSubfield> = [
  // Anthropology
  subfield(
    "human-evolution",
    "Anthropology",
    "Human Evolution",
    "primary_topic.id:T10421",
  ),
  subfield(
    "indigenous-cultures",
    "Anthropology",
    "Indigenous Cultures",
    "primary_topic.id:T13864",
  ),
  subfield(
    "cultural-studies",
    "Anthropology",
    "Cultural Studies",
    "primary_topic.subfield.id:3316",
  ),

  // Archaeology
  subfield(
    "ancient-mediterranean",
    "Archaeology",
    "Ancient Mediterranean",
    "primary_topic.id:T13068|T12555",
  ),
  subfield(
    "cultural-heritage",
    "Archaeology",
    "Cultural Heritage",
    "primary_topic.id:T11846",
  ),
  subfield(
    "ancient-environments",
    "Archaeology",
    "Ancient Environments",
    "primary_topic.id:T10087",
  ),

  // Astronomy
  subfield(
    "cosmology",
    "Astronomy",
    "Cosmology",
    "primary_topic.id:T10095|T11960",
  ),
  subfield(
    "galaxies-and-stars",
    "Astronomy",
    "Galaxies & Stars",
    "primary_topic.id:T10026|T10039",
  ),
  subfield(
    "planetary-science",
    "Astronomy",
    "Planetary Science",
    "primary_topic.subfield.id:1912",
  ),

  // Biology
  subfield("genetics", "Biology", "Genetics", "primary_topic.subfield.id:1311"),
  subfield(
    "immunology",
    "Biology",
    "Immunology",
    "primary_topic.subfield.id:2403",
  ),
  subfield(
    "microbiology",
    "Biology",
    "Microbiology",
    "primary_topic.subfield.id:2404|2406",
  ),
  subfield(
    "molecular-biology",
    "Biology",
    "Molecular Biology",
    "primary_topic.subfield.id:1312|1307",
  ),

  // Business
  subfield(
    "strategy-and-management",
    "Business",
    "Strategy & Management",
    "primary_topic.subfield.id:1408",
  ),
  subfield(
    "marketing",
    "Business",
    "Marketing",
    "primary_topic.subfield.id:1406",
  ),
  subfield(
    "innovation",
    "Business",
    "Innovation",
    "primary_topic.subfield.id:1405",
  ),

  // Chemistry
  subfield(
    "organic-chemistry",
    "Chemistry",
    "Organic Chemistry",
    "primary_topic.subfield.id:1605",
  ),
  subfield(
    "catalysis",
    "Chemistry",
    "Catalysis",
    "primary_topic.subfield.id:1503|2505",
  ),
  subfield(
    "electrochemistry",
    "Chemistry",
    "Electrochemistry",
    "primary_topic.subfield.id:1603",
  ),

  // Climate
  subfield(
    "climate-modeling",
    "Climate",
    "Climate Modeling",
    "primary_topic.id:T10029",
  ),
  subfield(
    "atmospheric-science",
    "Climate",
    "Atmospheric Science",
    "primary_topic.subfield.id:1902",
  ),
  subfield(
    "paleoclimatology",
    "Climate",
    "Paleoclimatology",
    "primary_topic.id:T10017|T10644",
  ),

  // Computer Science
  subfield(
    "cybersecurity",
    "Computer Science",
    "Cybersecurity",
    `primary_topic.id:${cybersecurityTopicIds.join("|")}`,
  ),
  subfield(
    "artificial-intelligence",
    "Computer Science",
    "Artificial Intelligence",
    "primary_topic.subfield.id:1702",
  ),
  subfield(
    "computer-networks",
    "Computer Science",
    "Computer Networks",
    "primary_topic.subfield.id:1705",
  ),
  subfield(
    "software-engineering",
    "Computer Science",
    "Software Engineering",
    "primary_topic.subfield.id:1712",
  ),
  subfield(
    "human-computer-interaction",
    "Computer Science",
    "Human-Computer Interaction",
    "primary_topic.subfield.id:1709",
  ),

  // Ecology
  subfield(
    "evolution",
    "Ecology",
    "Evolution",
    "primary_topic.subfield.id:1105",
  ),
  subfield(
    "conservation",
    "Ecology",
    "Conservation",
    "primary_topic.subfield.id:2309",
  ),
  subfield(
    "ecological-modeling",
    "Ecology",
    "Ecological Modeling",
    "primary_topic.subfield.id:2302",
  ),

  // Economics
  subfield("finance", "Economics", "Finance", "primary_topic.subfield.id:2003"),
  subfield(
    "econometrics",
    "Economics",
    "Econometrics",
    "primary_topic.subfield.id:2002",
  ),
  subfield(
    "economic-development",
    "Economics",
    "Economic Development",
    "primary_topic.subfield.id:3303",
  ),

  // Education
  subfield(
    "science-education",
    "Education",
    "Science Education",
    "primary_topic.id:T10072",
  ),
  subfield(
    "higher-education",
    "Education",
    "Higher Education",
    "primary_topic.id:T10546",
  ),
  subfield(
    "early-childhood",
    "Education",
    "Early Childhood",
    "primary_topic.id:T10589",
  ),

  // Energy
  subfield(
    "renewable-energy",
    "Energy",
    "Renewable Energy",
    "primary_topic.subfield.id:2105",
  ),
  subfield(
    "nuclear-energy",
    "Energy",
    "Nuclear Energy",
    "primary_topic.subfield.id:2104",
  ),
  subfield(
    "power-engineering",
    "Energy",
    "Power Engineering",
    "primary_topic.subfield.id:2102",
  ),

  // Engineering
  subfield(
    "aerospace-engineering",
    "Engineering",
    "Aerospace Engineering",
    "primary_topic.subfield.id:2202",
  ),
  subfield(
    "biomedical-engineering",
    "Engineering",
    "Biomedical Engineering",
    "primary_topic.subfield.id:2204",
  ),
  subfield(
    "electrical-engineering",
    "Engineering",
    "Electrical Engineering",
    "primary_topic.subfield.id:2208",
  ),
  subfield(
    "mechanical-engineering",
    "Engineering",
    "Mechanical Engineering",
    "primary_topic.subfield.id:2210",
  ),

  // Environment
  subfield(
    "water-science",
    "Environment",
    "Water Science",
    "primary_topic.subfield.id:2312",
  ),
  subfield(
    "pollution",
    "Environment",
    "Pollution",
    "primary_topic.subfield.id:2310",
  ),
  subfield(
    "environmental-policy",
    "Environment",
    "Environmental Policy",
    "primary_topic.subfield.id:2308",
  ),

  // Geology
  subfield(
    "geophysics",
    "Geology",
    "Geophysics",
    "primary_topic.subfield.id:1908",
  ),
  subfield(
    "oceanography",
    "Geology",
    "Oceanography",
    "primary_topic.subfield.id:1910",
  ),
  subfield(
    "paleontology",
    "Geology",
    "Paleontology",
    "primary_topic.subfield.id:1911",
  ),

  // Health
  subfield(
    "oncology",
    "Health",
    "Oncology",
    "primary_topic.subfield.id:2730|1306",
  ),
  subfield(
    "cardiology",
    "Health",
    "Cardiology",
    "primary_topic.subfield.id:2705",
  ),
  subfield(
    "infectious-diseases",
    "Health",
    "Infectious Diseases",
    "primary_topic.subfield.id:2725",
  ),
  subfield(
    "public-health",
    "Health",
    "Public Health",
    "primary_topic.subfield.id:2739|2713",
  ),

  // History
  subfield(
    "classical-antiquity",
    "History",
    "Classical Antiquity",
    "primary_topic.id:T10165",
  ),
  subfield(
    "medieval-history",
    "History",
    "Medieval History",
    "primary_topic.id:T10595",
  ),
  subfield(
    "political-history",
    "History",
    "Political History",
    "primary_topic.id:T12454",
  ),

  // Law
  subfield(
    "criminal-law",
    "Law",
    "Criminal Law",
    "primary_topic.id:T13376|T12736",
  ),
  subfield(
    "intellectual-property",
    "Law",
    "Intellectual Property",
    "primary_topic.id:T13842",
  ),
  subfield(
    "administrative-law",
    "Law",
    "Administrative Law",
    "primary_topic.id:T12986",
  ),

  // Linguistics
  subfield(
    "syntax-and-semantics",
    "Linguistics",
    "Syntax & Semantics",
    "primary_topic.id:T10034",
  ),
  subfield(
    "language-evolution",
    "Linguistics",
    "Language Evolution",
    "primary_topic.id:T12768",
  ),
  subfield(
    "translation-studies",
    "Linguistics",
    "Translation Studies",
    "primary_topic.id:T10759",
  ),

  // Mathematics
  subfield(
    "number-theory",
    "Mathematics",
    "Number Theory",
    "primary_topic.subfield.id:2602",
  ),
  subfield(
    "statistics-and-probability",
    "Mathematics",
    "Statistics & Probability",
    "primary_topic.subfield.id:2613|1804",
  ),
  subfield(
    "geometry-and-topology",
    "Mathematics",
    "Geometry & Topology",
    "primary_topic.subfield.id:2608",
  ),

  // Neuroscience
  subfield(
    "cognitive-neuroscience",
    "Neuroscience",
    "Cognitive Neuroscience",
    "primary_topic.subfield.id:2805",
  ),
  subfield(
    "cellular-neuroscience",
    "Neuroscience",
    "Cellular Neuroscience",
    "primary_topic.subfield.id:2804",
  ),
  subfield(
    "behavioral-neuroscience",
    "Neuroscience",
    "Behavioral Neuroscience",
    "primary_topic.subfield.id:2802",
  ),

  // Philosophy
  subfield("ethics", "Philosophy", "Ethics", "primary_topic.id:T10297"),
  subfield(
    "philosophy-of-science",
    "Philosophy",
    "Philosophy of Science",
    "primary_topic.subfield.id:1207",
  ),
  subfield(
    "phenomenology",
    "Philosophy",
    "Phenomenology",
    "primary_topic.id:T11592",
  ),

  // Physics
  subfield(
    "high-energy-physics",
    "Physics",
    "High Energy Physics",
    "primary_topic.subfield.id:3106",
  ),
  subfield(
    "condensed-matter",
    "Physics",
    "Condensed Matter",
    "primary_topic.subfield.id:3104",
  ),
  subfield(
    "quantum-optics",
    "Physics",
    "Quantum Optics",
    "primary_topic.subfield.id:3107",
  ),
  subfield(
    "statistical-physics",
    "Physics",
    "Statistical Physics",
    "primary_topic.subfield.id:3109",
  ),

  // Political Science
  subfield(
    "international-relations",
    "Political Science",
    "International Relations",
    "primary_topic.id:T10053",
  ),
  subfield(
    "electoral-systems",
    "Political Science",
    "Electoral Systems",
    "primary_topic.id:T10108",
  ),
  subfield(
    "public-policy",
    "Political Science",
    "Public Policy",
    "primary_topic.id:T10213",
  ),

  // Psychology
  subfield(
    "cognitive-psychology",
    "Psychology",
    "Cognitive Psychology",
    "primary_topic.subfield.id:3205",
  ),
  subfield(
    "clinical-psychology",
    "Psychology",
    "Clinical Psychology",
    "primary_topic.subfield.id:3203",
  ),
  subfield(
    "social-psychology",
    "Psychology",
    "Social Psychology",
    "primary_topic.subfield.id:3207",
  ),

  // Religion
  subfield(
    "biblical-studies",
    "Religion",
    "Biblical Studies",
    "primary_topic.id:T10362",
  ),
  subfield(
    "buddhist-studies",
    "Religion",
    "Buddhist Studies",
    "primary_topic.id:T11563",
  ),
  subfield(
    "islamic-studies",
    "Religion",
    "Islamic Studies",
    "primary_topic.id:T13815|T13646",
  ),

  // Sociology
  subfield(
    "urban-studies",
    "Sociology",
    "Urban Studies",
    "primary_topic.subfield.id:3322",
  ),
  subfield(
    "demography",
    "Sociology",
    "Demography",
    "primary_topic.subfield.id:3317",
  ),
  subfield(
    "communication",
    "Sociology",
    "Communication",
    "primary_topic.subfield.id:3315",
  ),
]

const subfieldById = new Map<string, TopicSubfield>(
  topicSubfields.map((entry) => [entry.id, entry] as const),
)

/**
 * Looks up a single sub-field definition by its slug id.
 * @param id - Sub-field slug (case-insensitive).
 * @returns The matching sub-field, or undefined when unknown.
 */
export function findTopicSubfield(id: string): TopicSubfield | undefined {
  return subfieldById.get(id.trim().toLowerCase())
}

/**
 * Lists all curated sub-fields belonging to a broad topic.
 * @param topic - Broad navigation topic.
 * @returns Sub-fields under that topic, in definition order.
 */
export function subfieldsForTopic(topic: Topic): ReadonlyArray<TopicSubfield> {
  return topicSubfields.filter((entry) => entry.topic === topic)
}
