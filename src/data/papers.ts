import type { Paper } from "@/api/paper-schema"
import { estimateReadMinutes } from "@/lib/openalex"

/**
 * The offline edition: fifteen real open-access works, frozen from OpenAlex on
 * 2026-12-02 and served only when the pool is empty and the source is down.
 * Every field is the source's own metadata, so each clipping still links to
 * the work it describes. The seed is never written to the pool.
 */
const clippings: ReadonlyArray<Omit<Paper, "readMinutes">> = [
  {
    id: "https://openalex.org/W4401306886",
    title: "The Llama 3 Herd of Models",
    authors: [
      "Aaron Grattafiori",
      "Abhimanyu Dubey",
      "Jauhri, Abhinav",
      "Pandey, Abhinav",
      "Kadian, Abhishek",
      "Al-Dahle, Ahmad",
    ],
    abstract:
      "Modern artificial intelligence (AI) systems are powered by foundation models. This paper presents a new set of foundation models, called Llama 3. It is a herd of language models that natively support multilinguality, coding, reasoning, and tool usage. Our largest model is a dense Transformer with 405B parameters and a context window of up to 128K tokens. This paper presents an extensive empirical evaluation of Llama 3. We find that Llama 3 delivers comparable quality to leading language models such as GPT-4 on a plethora of tasks. We publicly release Llama 3, including pre-trained and post-trained versions of the 405B parameter language model and our Llama Guard 3 model for input and output safety. The paper also presents the results of experiments in which we integrate image, video, and speech capabilities into Llama 3 via a compositional approach. We observe this approach performs competitively with the state-of-the-art on image, video, and speech recognition tasks. The resulting models are not yet being broadly released as they are still under development.",
    summary:
      "Modern artificial intelligence (AI) systems are powered by foundation models. This paper presents a new set of foundation models, called Llama 3. It is a herd of language models that natively support multilinguality, ...",
    year: 2024,
    venue: "arXiv",
    establishedJournal: false,
    topics: [
      "Computer Science",
    ],
    tags: [
      "Llama 3",
      "foundation models",
      "multilingual language models",
      "tool use",
      "multimodal integration",
    ],
    access: "open",
    citations: 30970,
    site: "arXiv",
    source: "curated",
    externalUrl: "https://arxiv.org/abs/2407.21783",
  },
  {
    id: "https://openalex.org/W4308834893",
    title:
      "The STRING database in 2023: protein–protein association networks and functional enrichment analyses for any sequenced genome of interest",
    authors: [
      "Damian Szklarczyk",
      "Rebecca L. Kirsch",
      "Mikaela Koutrouli",
      "Katerina C. Nastou",
      "Farrokh Mehryary",
      "Radja Hachilif",
    ],
    abstract:
      "Much of the complexity within cells arises from functional and regulatory interactions among proteins. The core of these interactions is increasingly known, but novel interactions continue to be discovered, and the information remains scattered across different database resources, experimental modalities and levels of mechanistic detail. The STRING database (https://string-db.org/) systematically collects and integrates protein-protein interactions-both physical interactions as well as functional associations. The data originate from a number of sources: automated text mining of the scientific literature, computational interaction predictions from co-expression, conserved genomic context, databases of interaction experiments and known complexes/pathways from curated sources. All of these interactions are critically assessed, scored, and subsequently automatically transferred to less well-studied organisms using hierarchical orthology information. The data can be accessed via the website, but also programmatically and via bulk downloads. The most recent developments in STRING (version 12.0) are: (i) it is now possible to create, browse and analyze a full interaction network for any novel genome of interest, by submitting its complement of encoded proteins, (ii) the co-expression channel now uses variational auto-encoders to predict interactions, and it covers two new sources, single-cell RNA-seq and experimental proteomics data and (iii) the confidence in each experimentally derived interaction is now estimated based on the detection method used, and communicated to the user in the web-interface. Furthermore, STRING continues to enhance its facilities for functional enrichment analysis, which are now fully available also for user-submitted genomes.",
    summary:
      "Much of the complexity within cells arises from functional and regulatory interactions among proteins. The core of these interactions is increasingly known, but novel interactions continue to be discovered, and the in...",
    year: 2022,
    venue: "Nucleic Acids Research",
    establishedJournal: true,
    topics: [
      "Biology",
      "Psychology",
    ],
    tags: [
      "STRING database",
      "protein-protein interaction",
      "functional association",
      "interaction networks",
      "functional enrichment",
    ],
    access: "open",
    citations: 11385,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.1093/nar/gkac1000",
  },
  {
    id: "https://openalex.org/W4281398834",
    title:
      "Understanding the role of digital technologies in education: A review",
    authors: [
      "Abid Haleem",
      "Mohd Javaid",
      "Mohammad Asim Qadri",
      "Rajiv Suman",
    ],
    abstract:
      "One of the fundamental components of the United Nations’ sustainable development 2030 agenda is quality education. It aims to ensure inclusive and equitable quality education for all. Digital technologies have emerged as an essential tool to achieve this goal. These technologies are simple to detect emissions sources, prevent additional damage through improved energy efficiency and lower-carbon alternatives to fossil fuels, and even remove surplus greenhouse gases from the environment. Digital technologies strive to decrease or eliminate pollution and waste while increasing production and efficiency. These technologies have shown a powerful impact on the education system. The recent COVID-19 Pandemic has further institutionalised the applications of digital technologies in education. These digital technologies have made a paradigm shift in the entire education system. It is not only a knowledge provider but also a co-creator of information, a mentor, and an assessor. Technological improvements in education have made life easier for students. Instead of using pen and paper, students nowadays use various software and tools to create presentations and projects. When compared to a stack of notebooks, an iPad is relatively light. When opposed to a weighty book, surfing an E-book is easier. These methods aid in increasing interest in research. This paper is brief about the need for digital technologies in education and discusses major applications and challenges in education.",
    summary:
      "One of the fundamental components of the United Nations’ sustainable development 2030 agenda is quality education. It aims to ensure inclusive and equitable quality education for all. Digital technologies have emerged...",
    year: 2022,
    venue: "Sustainable Operations and Computers",
    establishedJournal: true,
    topics: [
      "Climate",
      "Education",
      "Psychology",
    ],
    tags: [
      "digital technologies in education",
      "quality education",
      "Sustainable Development Goal 4",
      "COVID-19 pandemic",
      "educational technology",
    ],
    access: "open",
    citations: 5970,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.1016/j.susoc.2022.05.004",
  },
  {
    id: "https://openalex.org/W4384464487",
    title:
      "Students’ voices on generative AI: perceptions, benefits, and challenges in higher education",
    authors: [
      "Cecilia Ka Yuk Chan",
      "Wenjie Hu",
    ],
    abstract:
      "This study explores university students’ perceptions of generative AI (GenAI) technologies, such as ChatGPT, in higher education, focusing on familiarity, their willingness to engage, potential benefits and challenges, and effective integration. A survey of 399 undergraduate and postgraduate students from various disciplines in Hong Kong revealed a generally positive attitude towards GenAI in teaching and learning. Students recognized the potential for personalized learning support, writing and brainstorming assistance, and research and analysis capabilities. However, concerns about accuracy, privacy, ethical issues, and the impact on personal development, career prospects, and societal values were also expressed. According to John Biggs’ 3P model, student perceptions significantly influence learning approaches and outcomes. By understanding students’ perceptions, educators and policymakers can tailor GenAI technologies to address needs and concerns while promoting effective learning outcomes. Insights from this study can inform policy development around the integration of GenAI technologies into higher education. By understanding students’ perceptions and addressing their concerns, policymakers can create well-informed guidelines and strategies for the responsible and effective implementation of GenAI tools, ultimately enhancing teaching and learning experiences in higher education.",
    summary:
      "This study explores university students’ perceptions of generative AI (GenAI) technologies, such as ChatGPT, in higher education, focusing on familiarity, their willingness to engage, potential benefits and challenges...",
    year: 2023,
    venue:
      "International Journal of Educational Technology in Higher Education",
    establishedJournal: true,
    topics: [
      "Education",
      "Economics",
    ],
    tags: [
      "generative AI",
      "ChatGPT",
      "student perceptions",
      "higher education",
      "AI in teaching and learning",
    ],
    access: "open",
    citations: 4827,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.1186/s41239-023-00411-8",
  },
  {
    id: "https://openalex.org/W3194472989",
    title:
      "A new framework for developing and evaluating complex interventions: update of Medical Research Council guidance",
    authors: [
      "Kathryn Skivington",
      "Lynsay Matthews",
      "Sharon Anne Simpson",
      "Peter Craig",
      "Janis Baird",
      "Jane M. Blazeby",
    ],
    abstract:
      "The UK Medical Research Council’s widely used guidance for developing and evaluating complex interventions has been replaced by a new framework, commissioned jointly by the Medical Research Council and the National Institute for Health Research, which takes account of recent developments in theory and methods and the need to maximise the efficiency, use, and impact of research.",
    summary:
      "The UK Medical Research Council’s widely used guidance for developing and evaluating complex interventions has been replaced by a new framework, commissioned jointly by the Medical Research Council and the National In...",
    year: 2021,
    venue: "BMJ",
    establishedJournal: true,
    topics: [
      "Health",
    ],
    tags: [
      "complex interventions",
      "intervention development",
      "intervention evaluation",
      "research efficiency",
      "research impact",
    ],
    access: "open",
    citations: 7749,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.1136/bmj.n2061",
  },
  {
    id: "https://openalex.org/W4388823657",
    title:
      "A Comprehensive Review of YOLO Architectures in Computer Vision: From YOLOv1 to YOLOv8 and YOLO-NAS",
    authors: [
      "Juan R. Terven",
      "Diana Margarita Córdova Esparza",
      "Julio-Alejandro Romero-González",
    ],
    abstract:
      "YOLO has become a central real-time object detection system for robotics, driverless cars, and video monitoring applications. We present a comprehensive analysis of YOLO’s evolution, examining the innovations and contributions in each iteration from the original YOLO up to YOLOv8, YOLO-NAS, and YOLO with transformers. We start by describing the standard metrics and postprocessing; then, we discuss the major changes in network architecture and training tricks for each model. Finally, we summarize the essential lessons from YOLO’s development and provide a perspective on its future, highlighting potential research directions to enhance real-time object detection systems.",
    summary:
      "YOLO has become a central real-time object detection system for robotics, driverless cars, and video monitoring applications. We present a comprehensive analysis of YOLO’s evolution, examining the innovations and cont...",
    year: 2023,
    venue: "Machine Learning and Knowledge Extraction",
    establishedJournal: true,
    topics: [
      "Computer Science",
    ],
    tags: [
      "YOLO",
      "real-time object detection",
      "YOLOv8",
      "YOLO-NAS",
      "network architecture evolution",
    ],
    access: "open",
    citations: 4788,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.3390/make5040083",
  },
  {
    id: "https://openalex.org/W4283387379",
    title:
      "How much should we trust staggered difference-in-differences estimates?",
    authors: [
      "Andrew Baker",
      "David F. Larcker",
      "Charles C. Y. Wang",
    ],
    abstract:
      "We explain when and how staggered difference-in-differences regression estimators, commonly applied to assess the impact of policy changes, are biased. These biases are likely to be relevant for a large portion of research settings in finance, accounting, and law that rely on staggered treatment timing, and can result in Type-I and Type-II errors. We summarize three alternative estimators developed in the econometrics and applied literature for addressing these biases, including their differences and tradeoffs. We apply these estimators to re-examine prior published results and show, in many cases, the alternative causal estimates or inferences differ substantially from prior papers.",
    summary:
      "We explain when and how staggered difference-in-differences regression estimators, commonly applied to assess the impact of policy changes, are biased. These biases are likely to be relevant for a large portion of res...",
    year: 2022,
    venue: "Journal of Financial Economics",
    establishedJournal: true,
    topics: [
      "Economics",
    ],
    tags: [
      "staggered treatment effects",
      "staggered difference-in-differences",
      "estimation bias",
      "treatment timing",
      "type I and type II errors",
    ],
    access: "open",
    citations: 3861,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.1016/j.jfineco.2022.01.004",
  },
  {
    id: "https://openalex.org/W1521266393",
    title: "Circuit quantum electrodynamics",
    authors: [
      "Alexandre Blais",
      "Arne L. Grimsmo",
      "S. M. Girvin",
      "Andreas J. Wallraff",
    ],
    abstract:
      "This review surveys the development over the last 15 years of circuit quantum electrodynamics, the nonlinear quantum optics of microwave electrical circuits. In analogy to cavity quantum electrodynamics, lasers are replaced by rf signal generators, optical cavities by superconducting resonators, and atoms by superconducting qubits. Circuit QED offers enhanced light-matter coupling in which strong quantum optical nonlinearities are observable at the level of individual photons. This new parameter regime leads to unique capabilities for fundamental studies in quantum optics, nearly ideal quantum-limited measurements, and quantum computation.",
    summary:
      "This review surveys the development over the last 15 years of circuit quantum electrodynamics, the nonlinear quantum optics of microwave electrical circuits. In analogy to cavity quantum electrodynamics, lasers are re...",
    year: 2021,
    venue: "Reviews of Modern Physics",
    establishedJournal: true,
    topics: [
      "Physics",
      "Psychology",
    ],
    tags: [
      "circuit quantum electrodynamics",
      "superconducting qubits",
      "superconducting resonators",
      "light-matter coupling",
      "nonlinear quantum optics",
    ],
    access: "open",
    citations: 2479,
    site: "arXiv",
    source: "curated",
    externalUrl: "http://arxiv.org/abs/2005.12667",
  },
  {
    id: "https://openalex.org/W4386706488",
    title: "Earth beyond six of nine planetary boundaries",
    authors: [
      "Katherine Richardson",
      "Will Steffen",
      "Wolfgang Lucht",
      "Jørgen Bendtsen",
      "Sarah Cornell",
      "Jonathan F. Donges",
    ],
    abstract:
      "This planetary boundaries framework update finds that six of the nine boundaries are transgressed, suggesting that Earth is now well outside of the safe operating space for humanity. Ocean acidification is close to being breached, while aerosol loading regionally exceeds the boundary. Stratospheric ozone levels have slightly recovered. The transgression level has increased for all boundaries earlier identified as overstepped. As primary production drives Earth system biosphere functions, human appropriation of net primary production is proposed as a control variable for functional biosphere integrity. This boundary is also transgressed. Earth system modeling of different levels of the transgression of the climate and land system change boundaries illustrates that these anthropogenic impacts on Earth system must be considered in a systemic context.",
    summary:
      "This planetary boundaries framework update finds that six of the nine boundaries are transgressed, suggesting that Earth is now well outside of the safe operating space for humanity. Ocean acidification is close to be...",
    year: 2023,
    venue: "Science Advances",
    establishedJournal: true,
    topics: [
      "Climate",
      "Computer Science",
    ],
    tags: [
      "planetary boundaries",
      "safe operating space",
      "ocean acidification",
      "aerosol loading",
      "stratospheric ozone recovery",
    ],
    access: "open",
    citations: 5068,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.1126/sciadv.adh2458",
  },
  {
    id: "https://openalex.org/W3159250634",
    title:
      "To Trust or to Think: Cognitive Forcing Functions Can Reduce Overreliance on AI in AI-assisted Decision-making",
    authors: [
      "Zana Buçinca",
      "Maja Barbara Malaya",
      "Krzysztof Z. Gajos",
    ],
    abstract:
      "People supported by AI-powered decision support tools frequently overrely on the AI: they accept an AI's suggestion even when that suggestion is wrong. Adding explanations to the AI decisions does not appear to reduce the overreliance and some studies suggest that it might even increase it. Informed by the dual-process theory of cognition, we posit that people rarely engage analytically with each individual AI recommendation and explanation, and instead develop general heuristics about whether and when to follow the AI suggestions. Building on prior research on medical decision-making, we designed three cognitive forcing interventions to compel people to engage more thoughtfully with the AI-generated explanations. We conducted an experiment (N=199), in which we compared our three cognitive forcing designs to two simple explainable AI approaches and to a no-AI baseline. The results demonstrate that cognitive forcing significantly reduced overreliance compared to the simple explainable AI approaches. However, there was a trade-off: people assigned the least favorable subjective ratings to the designs that reduced the overreliance the most. To audit our work for intervention-generated inequalities, we investigated whether our interventions benefited equally people with different levels of Need for Cognition (i.e., motivation to engage in effortful mental activities). Our results show that, on average, cognitive forcing interventions benefited participants higher in Need for Cognition more. Our research suggests that human cognitive motivation moderates the effectiveness of explainable AI solutions.",
    summary:
      "People supported by AI-powered decision support tools frequently overrely on the AI: they accept an AI's suggestion even when that suggestion is wrong. Adding explanations to the AI decisions does not appear to reduce...",
    year: 2021,
    venue: "Proceedings of the ACM on Human-Computer Interaction",
    establishedJournal: true,
    topics: [
      "Psychology",
    ],
    tags: [
      "overreliance on AI",
      "AI-assisted decision-making",
      "explainable AI",
      "AI explanations",
      "dual-process theory",
    ],
    access: "open",
    citations: 2331,
    site: "arXiv",
    source: "curated",
    externalUrl: "http://arxiv.org/abs/2102.09692",
  },
  {
    id: "https://openalex.org/W4224912544",
    title:
      "Do As I Can, Not As I Say: Grounding Language in Robotic Affordances",
    authors: [
      "Ahn, Michael",
      "Anthony Brohan",
      "Noah Brown",
      "Yevgen Chebotar",
      "Cortes, Omar",
      "Byron L. David",
    ],
    abstract:
      "Large language models can encode a wealth of semantic knowledge about the world. Such knowledge could be extremely useful to robots aiming to act upon high-level, temporally extended instructions expressed in natural language. However, a significant weakness of language models is that they lack real-world experience, which makes it difficult to leverage them for decision making within a given embodiment. For example, asking a language model to describe how to clean a spill might result in a reasonable narrative, but it may not be applicable to a particular agent, such as a robot, that needs to perform this task in a particular environment. We propose to provide real-world grounding by means of pretrained skills, which are used to constrain the model to propose natural language actions that are both feasible and contextually appropriate. The robot can act as the language model's \"hands and eyes,\" while the language model supplies high-level semantic knowledge about the task. We show how low-level skills can be combined with large language models so that the language model provides high-level knowledge about the procedures for performing complex and temporally-extended instructions, while value functions associated with these skills provide the grounding necessary to connect this knowledge to a particular physical environment. We evaluate our method on a number of real-world robotic tasks, where we show the need for real-world grounding and that this approach is capable of completing long-horizon, abstract, natural language instructions on a mobile manipulator. The project's website and the video can be found at https://say-can.github.io/.",
    summary:
      "Large language models can encode a wealth of semantic knowledge about the world. Such knowledge could be extremely useful to robots aiming to act upon high-level, temporally extended instructions expressed in natural ...",
    year: 2022,
    venue: "arXiv",
    establishedJournal: false,
    topics: [
      "Computer Science",
    ],
    tags: [
      "large language models",
      "natural language instructions",
      "mobile manipulators",
      "value function",
    ],
    access: "open",
    citations: 4133,
    site: "arXiv",
    source: "curated",
    externalUrl: "http://arxiv.org/abs/2204.01691",
  },
  {
    id: "https://openalex.org/W3120694366",
    title:
      "Introducing the “15-Minute City”: Sustainability, Resilience and Place Identity in Future Post-Pandemic Cities",
    authors: [
      "Carlos Moreno",
      "Zaheer Allam",
      "Didier Chabaud",
      "Catherine Gall",
      "Florent Pratlong",
    ],
    abstract:
      "The socio-economic impacts on cities during the COVID-19 pandemic have been brutal, leading to increasing inequalities and record numbers of unemployment around the world. While cities endure lockdowns in order to ensure decent levels of health, the challenges linked to the unfolding of the pandemic have led to the need for a radical re-think of the city, leading to the re-emergence of a concept, initially proposed in 2016 by Carlos Moreno: the “15-Minute City”. The concept, offering a novel perspective of “chrono-urbanism”, adds to existing thematic of Smart Cities and the rhetoric of building more humane urban fabrics, outlined by Christopher Alexander, and that of building safer, more resilient, sustainable and inclusive cities, as depicted in the Sustainable Development Goal 11 of the United Nations. With the concept gaining ground in popular media and its subsequent adoption at policy level in a number of cities of varying scale and geographies, the present paper sets forth to introduce the concept, its origins, intent and future directions.",
    summary:
      "The socio-economic impacts on cities during the COVID-19 pandemic have been brutal, leading to increasing inequalities and record numbers of unemployment around the world. While cities endure lockdowns in order to ens...",
    year: 2021,
    venue: "Smart Cities",
    establishedJournal: true,
    topics: [
      "Economics",
      "Health",
    ],
    tags: [
      "15-minute city",
      "chrono-urbanism",
      "urban resilience",
      "sustainable cities",
      "place identity",
    ],
    access: "open",
    citations: 2841,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.3390/smartcities4010006",
  },
  {
    id: "https://openalex.org/W3132661792",
    title: "Inference and analysis of cell-cell communication using CellChat",
    authors: [
      "Suoqin Jin",
      "Christian Fernando Guerrero‐Juarez",
      "Lihua Zhang",
      "Ivan Chang",
      "Raúl Ramos",
      "Chen‐Hsiang Kuan",
    ],
    abstract:
      "Understanding global communications among cells requires accurate representation of cell-cell signaling links and effective systems-level analyses of those links. We construct a database of interactions among ligands, receptors and their cofactors that accurately represent known heteromeric molecular complexes. We then develop CellChat, a tool that is able to quantitatively infer and analyze intercellular communication networks from single-cell RNA-sequencing (scRNA-seq) data. CellChat predicts major signaling inputs and outputs for cells and how those cells and signals coordinate for functions using network analysis and pattern recognition approaches. Through manifold learning and quantitative contrasts, CellChat classifies signaling pathways and delineates conserved and context-specific pathways across different datasets. Applying CellChat to mouse and human skin datasets shows its ability to extract complex signaling patterns. Our versatile and easy-to-use toolkit CellChat and a web-based Explorer ( http://www.cellchat.org/ ) will help discover novel intercellular communications and build cell-cell communication atlases in diverse tissues.",
    summary:
      "Understanding global communications among cells requires accurate representation of cell-cell signaling links and effective systems-level analyses of those links. We construct a database of interactions among ligands,...",
    year: 2021,
    venue: "Nature Communications",
    establishedJournal: true,
    topics: [
      "Biology",
      "Education",
    ],
    tags: [
      "intercellular communication",
      "CellChat",
      "ligand-receptor interactions",
      "signaling pathway inference",
      "single-cell RNA sequencing",
    ],
    access: "open",
    citations: 9708,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.1038/s41467-021-21246-9",
  },
  {
    id: "https://openalex.org/W4361204578",
    title:
      "A SWOT analysis of ChatGPT: Implications for educational practice and research",
    authors: [
      "Mohammadreza Farrokhnia",
      "Seyyed Kazem Banihashem",
      "Omid Noroozi",
      "Arjen E. J. Wals",
    ],
    abstract:
      "ChatGPT is an AI tool that has sparked debates about its potential implications for education. We used the SWOT analysis framework to outline ChatGPT’s strengths and weaknesses and to discuss its opportunities for and threats to education. The strengths include using a sophisticated natural language model to generate plausible answers, self-improving capability, and providing personalised and real-time responses. As such, ChatGPT can increase access to information, facilitate personalised and complex learning, and decrease teaching workload, thereby making key processes and tasks more efficient. The weaknesses are a lack of deep understanding, difficulty in evaluating the quality of responses, a risk of bias and discrimination, and a lack of higher-order thinking skills. Threats to education include a lack of understanding of the context, threatening academic integrity, perpetuating discrimination in education, democratising plagiarism, and declining high-order cognitive skills. We provide agenda for educational practice and research in times of ChatGPT.",
    summary:
      "ChatGPT is an AI tool that has sparked debates about its potential implications for education. We used the SWOT analysis framework to outline ChatGPT’s strengths and weaknesses and to discuss its opportunities for and...",
    year: 2023,
    venue: "Innovations in Education and Teaching International",
    establishedJournal: true,
    topics: [
      "Education",
      "Psychology",
    ],
    tags: [
      "ChatGPT",
      "large language models",
      "artificial intelligence in education",
      "academic integrity",
      "plagiarism",
    ],
    access: "open",
    citations: 2382,
    site: "OpenAlex",
    source: "curated",
    externalUrl: "https://doi.org/10.1080/14703297.2023.2195846",
  },
  {
    id: "https://openalex.org/W4384918448",
    title: "Llama 2: Open Foundation and Fine-Tuned Chat Models",
    authors: [
      "Hugo Touvron",
      "Martin, Louis",
      "Stone, Kevin",
      "Albert, Peter",
      "Amjad Almahairi",
      "Yasmine Babaei",
    ],
    abstract:
      "In this work, we develop and release Llama 2, a collection of pretrained and fine-tuned large language models (LLMs) ranging in scale from 7 billion to 70 billion parameters. Our fine-tuned LLMs, called Llama 2-Chat, are optimized for dialogue use cases. Our models outperform open-source chat models on most benchmarks we tested, and based on our human evaluations for helpfulness and safety, may be a suitable substitute for closed-source models. We provide a detailed description of our approach to fine-tuning and safety improvements of Llama 2-Chat in order to enable the community to build on our work and contribute to the responsible development of LLMs.",
    summary:
      "In this work, we develop and release Llama 2, a collection of pretrained and fine-tuned large language models (LLMs) ranging in scale from 7 billion to 70 billion parameters. Our fine-tuned LLMs, called Llama 2-Chat, ...",
    year: 2023,
    venue: "arXiv",
    establishedJournal: false,
    topics: [
      "Computer Science",
    ],
    tags: [
      "Llama 2",
      "large language models",
      "open-source language models",
      "fine-tuning",
      "dialogue systems",
    ],
    access: "open",
    citations: 24897,
    site: "arXiv",
    source: "curated",
    externalUrl: "http://arxiv.org/abs/2307.09288",
  },
]
// Read time is measured from each abstract so the seed and the pool share one scale.
export const curatedPapers: ReadonlyArray<Paper> = clippings.map((
  clipping,
) => ({
  ...clipping,
  readMinutes: estimateReadMinutes(clipping.abstract),
}))
