/* Scénarios : « ce que vous voulez construire », en plus précis que les 17 objectifs.
   Un scénario = un objectif, des réponses déjà remplies et les skills retenus pour ce sujet (picks).
   - CATALOG est recopié de l'instantané du catalogue par prototype/tools/make-scenarios.mjs.
   - HAND est écrit à la main : phrase courte, réponses (dans l'ordre des questions de l'objectif, « a,b » pour un
     choix multiple), mots-clés du moteur (syntaxe de MAP dans reco.js) et façons de le dire (séparées par « | »).
     Un 5e champ remplace l'objectif de scenarios.tsv :
     - services en ligne : « app » impose une plateforme, qui n'a pas de sens pour eux et ferait passer devant leurs
       skills ceux d'applications mobiles ;
     - applications de bureau : « Créer un jeu ou de la 3D » ne les décrit pas ;
     - recherche scientifique et collecte de pages : « data » oblige à répondre une source et un résultat qui seraient faux. */
(function () {
  window.SA = window.SA || {};
  var SA = window.SA, T = SA.t;

  /* catalogue:début (écrit par prototype/tools/make-scenarios.mjs, ne pas modifier à la main) */
  var CATALOG = [
    ["page-web","Sites et pages","Page web simple","site",["nextlevelbuilder/ui-ux-pro-max-skill/ui-ux-pro-max","vercel-labs/agent-skills/web-design-guidelines","emilkowalski/skills/apple-design","github/awesome-copilot/web-design-reviewer"]],
    ["landing-page","Sites et pages","Landing page","site",["anthropics/skills/frontend-design","coreyhaines31/marketingskills/copywriting","coreyhaines31/marketingskills/cro"]],
    ["site-vitrine","Sites et pages","Site vitrine d’entreprise","site",["anthropics/skills/frontend-design","vercel-labs/agent-skills/web-design-guidelines"]],
    ["portfolio","Sites et pages","Portfolio","site",["anthropics/skills/frontend-design","mengto/skills/editorial-portfolio-chapters","mengto/skills/build-awwwards-quality-sites","juliobsz/skills/awwwards","juliobsz/skills/jury","motionsites-ai/claude-skill/motionsites-web-builder"]],
    ["blog","Sites et pages","Blog ou magazine","site",["coreyhaines31/marketingskills/copywriting","coreyhaines31/marketingskills/copy-editing","coreyhaines31/marketingskills/content-strategy","getsentry/skills/blog-writing-guide"]],
    ["site-doc","Sites et pages","Site de documentation","site",["mattpocock/skills/perfect-docs","anthropics/knowledge-work-plugins/documentation","antfu/skills/vitepress"]],
    ["site-evenement","Sites et pages","Page d’événement ou de lancement","site",["anthropics/skills/frontend-design","coreyhaines31/marketingskills/copywriting","coreyhaines31/marketingskills/launch"]],
    ["wordpress","Sites et pages","Site WordPress","ecommerce",["wordpress/agent-skills/blueprint","wordpress/agent-skills/wp-plugin-directory-guidelines","wordpress/agent-skills/wp-abilities-audit","wordpress/agent-skills/wp-patterns","wordpress/agent-skills/wp-playground","wordpress/agent-skills/wp-abilities-verify"]],
    ["webflow-framer","Sites et pages","Site Webflow ou Framer","site",["webflow/webflow-skills/webflow-clidesigner-extension","webflow/webflow-skills/webflow-clicloud"]],
    ["multilingue","Sites et pages","Site en plusieurs langues","site",["daymade/claude-code-skills/i18n-expert","formatjs/formatjs/localization-review","vudovn/ag-kit/i18n-localization","travisjneuman/.claude/i18n-localization"]],
    ["refonte","Sites et pages","Refonte d’un site existant","site",["anthropics/skills/frontend-design","vercel-labs/agent-skills/web-design-guidelines","dammyjay93/interface-design/interface-design"]],
    ["front-react","Front","Front React","frontend",["vercel-labs/agent-skills/vercel-react-best-practices","vercel-labs/agent-skills/vercel-react-view-transitions","affaan-m/ecc/frontend-patterns","asyrafhussin/agent-skills/react-vite-best-practices"]],
    ["front-next","Front","Application Next.js","frontend",["vercel-labs/agent-skills/vercel-react-best-practices","vercel/next.js/next-dev-loop","wshobson/agents/nextjs-app-router-patterns","sickn33/agentic-awesome-skills/nextjs-best-practices","sickn33/agentic-awesome-skills/nextjs-supabase-auth","mindrally/skills/nextjs-react-typescript","giuseppe-trisciuoglio/developer-kit/nextjs-app-router","wsimmonds/claude-nextjs-skills/nextjs-app-router-fundamentals"]],
    ["front-vue","Front","Front Vue ou Nuxt","frontend",["affaan-m/ecc/nuxt4-patterns","vuejs-ai/skills/vue-best-practices","vuejs-ai/skills/vue-debug-guides","vuejs-ai/skills/vue-router-best-practices","onmax/nuxt-skills/nuxt"]],
    ["front-svelte","Front","Front Svelte","frontend",["greensock/gsap-skills/gsap-frameworks","mindrally/skills/svelte","travisjneuman/.claude/svelte-development"]],
    ["front-angular","Front","Front Angular","frontend",["wshobson/agents/angular-migration","angular/angular/angular-developer"]],
    ["front-astro","Front","Site Astro","frontend",["clerk/skills/clerk-astro-patterns","tech-leads-club/agent-skills/perf-astro"]],
    ["tailwind","Front","Interface Tailwind et shadcn","frontend",["shadcn/ui/shadcn","wshobson/agents/tailwind-design-system","google-labs-code/stitch-skills/shadcn-ui","giuseppe-trisciuoglio/developer-kit/tailwind-css-patterns","giuseppe-trisciuoglio/developer-kit/shadcn-ui"]],
    ["dashboard","Front","Tableau de bord web","frontend",["anthropics/skills/frontend-design","vercel-labs/agent-skills/web-design-guidelines","dammyjay93/interface-design/interface-design"]],
    ["animation-web","Front","Animations et défilement","ux",["greensock/gsap-skills/gsap-core","greensock/gsap-skills/gsap-scrolltrigger","greensock/gsap-skills/gsap-timeline","greensock/gsap-skills/gsap-performance"]],
    ["pwa","Front","Application web installable (PWA)","frontend",["sickn33/agentic-awesome-skills/progressive-web-app","alinaqi/maggy/pwa-development","curiositech/some_claude_skills/pwa-expert","secondsky/claude-skills/progressive-web-app","mindrally/skills/pwa-development","jwynia/agent-skills/pwa-development"]],
    ["extension-navigateur","Front","Extension de navigateur","frontend",["googlechrome/modern-web-guidance/chrome-extensions","samber/cc-skills/crxjs","mindrally/skills/chrome-extension-development","samber/cc-skills/chrome-extension"]],
    ["saas","Applications web","SaaS complet","app",["better-auth/skills/better-auth-best-practices","better-auth/skills/organization-best-practices","wshobson/agents/stripe-integration","mblode/agent-skills/multi-tenant-architecture"]],
    ["outil-interne","Applications web","Outil interne","app",["dammyjay93/interface-design/interface-design","educlopez/ui-craft/ui-craft-dense-dashboard","travisjneuman/.claude/low-code-platforms"]],
    ["crm","Applications web","CRM ou gestion de clients","app",["coreyhaines31/marketingskills/revops","anthropics/knowledge-work-plugins/account-research","anthropics/knowledge-work-plugins/call-summary","anthropics/knowledge-work-plugins/pipeline-review","claude-office-skills/skills/pipedrive-automation"]],
    ["reservation","Applications web","Réservation et prise de rendez-vous","app",["calcom/cal.diy/calcom-api","ericrisco/rsc-harness/calendar-scheduling","rampstackco/claude-skills/scheduler-and-booking-design","louisblythe/sales-skills/appointment-booking"]],
    ["marketplace","Applications web","Place de marché","ecommerce",["wshobson/agents/stripe-integration","stripe/ai/connect-required-verification-information"]],
    ["temps-reel","Applications web","Chat ou temps réel","app",["rohitg00/awesome-claude-code-toolkit/websocket-realtime","microsoftdocs/agent-skills/azure-web-pubsub","secondsky/claude-skills/websocket-implementation","ancoleman/ai-design-components/implementing-realtime-sync"]],
    ["auth","Applications web","Connexion et comptes","securite",["firebase/agent-skills/firebase-auth-basics","better-auth/skills/better-auth-best-practices","better-auth/skills/two-factor-authentication-best-practices"]],
    ["app-ios","Mobile","Application iPhone et iPad","mobile",["affaan-m/ecc/liquid-glass-design","affaan-m/ecc/swiftui-patterns","wshobson/agents/mobile-ios-design","avdlee/swiftui-agent-skill/swiftui-expert-skill","wondelai/skills/ios-hig-design"]],
    ["app-android","Mobile","Application Android","mobile",["affaan-m/ecc/android-clean-architecture","jeffallan/claude-skills/kotlin-specialist","minimax-ai/skills/android-native-dev","alinaqi/maggy/android-kotlin","drjacky/claude-android-ninja/claude-android-ninja"]],
    ["app-react-native","Mobile","Application React Native ou Expo","mobile",["emilkowalski/skills/animate-expo","vercel-labs/agent-skills/vercel-react-native-skills","expo/skills/expo-dev-client","expo/skills/expo-module","expo/skills/expo-native-ui","expo/skills/expo-ui"]],
    ["app-flutter","Mobile","Application Flutter","mobile",["flutter/agent-plugins/flutter-apply-architecture-best-practices","flutter/agent-plugins/flutter-build-responsive-layout","flutter/agent-plugins/flutter-fix-layout-issues","flutter/agent-plugins/flutter-add-widget-test","flutter/agent-plugins/flutter-add-integration-test","flutter/agent-plugins/flutter-implement-json-serialization"]],
    ["kmp","Mobile","Kotlin Multiplatform","mobile",["affaan-m/ecc/android-clean-architecture","jeffallan/claude-skills/kotlin-specialist","travisjneuman/.claude/kotlin-multiplatform"]],
    ["app-store","Mobile","Publication sur les stores","mobile",["coreyhaines31/marketingskills/aso","expo/skills/eas-app-stores","rorkai/app-store-connect-cli-skills/asc-aso-audit"]],
    ["montre-widget","Mobile","Widget ou montre","mobile",["android/skills/wear-compose-m3","dpearson2699/swift-ios-skills/widgetkit","dpearson2699/swift-ios-skills/activitykit","dpearson2699/swift-ios-skills/relevancekit"]],
    ["app-macos","Ordinateur","Application macOS","desktop-jeu",["affaan-m/ecc/swiftui-patterns","avdlee/swiftui-agent-skill/swiftui-expert-skill","dpearson2699/swift-ios-skills/ios-accessibility","github/awesome-copilot/macos-golden-gate-design","daveebbelaar/bama/swift-swiftui"]],
    ["app-windows","Ordinateur","Application Windows","desktop-jeu",["microsoft/winappcli/winui-wpf-migration","microsoft/winappcli/winapp-ui-automation","managedcode/dotnet-skills/winui"]],
    ["app-linux","Ordinateur","Application Linux","desktop-jeu",["theqtcompanyrnd/agent-skills/qt-qml","theqtcompanyrnd/agent-skills/qt-qml-review","theqtcompanyrnd/agent-skills/qt-qml-docs","theqtcompanyrnd/agent-skills/qt-qml-test","theqtcompanyrnd/agent-skills/qt-qml-profiler"]],
    ["app-electron","Ordinateur","Application Electron","desktop-jeu",["mindrally/skills/electron-development"]],
    ["app-tauri","Ordinateur","Application Tauri","desktop-jeu",["mindrally/skills/tauri-development"]],
    ["outil-cli","Ordinateur","Outil en ligne de commande","app",["samber/cc-skills-golang/golang-cli","wshobson/agents/bats-testing-patterns","wshobson/agents/bash-defensive-patterns"]],
    ["extension-vscode","Ordinateur","Extension VS Code","app",["github/awesome-copilot/vscode-ext-commands","github/awesome-copilot/vscode-ext-localization"]],
    ["api-rest","Serveur et API","API REST","backend",["addyosmani/agent-skills/api-and-interface-design","wshobson/agents/nodejs-backend-patterns","affaan-m/ecc/api-design","wshobson/agents/api-design-principles","secondsky/claude-skills/rest-api-design","aj-geddes/useful-ai-prompts/rest-api-design"]],
    ["graphql","Serveur et API","API GraphQL","backend",["samber/cc-skills-golang/golang-graphql","apollographql/skills/graphql-schema","apollographql/skills/graphql-operations"]],
    ["back-node","Serveur et API","Serveur Node ou NestJS","backend",["wshobson/agents/nodejs-backend-patterns","affaan-m/ecc/nestjs-patterns","mcollina/skills/fastify-best-practices","jeffallan/claude-skills/nestjs-expert","kadajett/agent-nestjs-skills/nestjs-best-practices","giuseppe-trisciuoglio/developer-kit/nestjs"]],
    ["back-python","Serveur et API","Serveur Python (FastAPI, Django)","backend",["affaan-m/ecc/django-patterns","affaan-m/ecc/django-security","affaan-m/ecc/django-tdd","wshobson/agents/fastapi-templates","fastapi/fastapi/fastapi","mindrally/skills/fastapi-python"]],
    ["back-php","Serveur et API","Serveur PHP ou Laravel","backend",["affaan-m/ecc/laravel-patterns","affaan-m/ecc/laravel-tdd","affaan-m/ecc/laravel-security","jeffallan/claude-skills/php-pro","jeffallan/claude-skills/laravel-specialist"]],
    ["back-java","Serveur et API","Serveur Java ou Spring","backend",["affaan-m/ecc/springboot-patterns","affaan-m/ecc/java-coding-standards","affaan-m/ecc/springboot-security","github/awesome-copilot/create-spring-boot-java-project","github/awesome-copilot/java-springboot"]],
    ["back-dotnet","Serveur et API","Serveur .NET","backend",["dotnet/skills/dotnet-webapi","dotnet/skills/create-datadriven-aspnetcore","rmyndharis/antigravity-skills/dotnet-architect","mindrally/skills/dotnet"]],
    ["back-go","Serveur et API","Service Go","backend",["samber/cc-skills-golang/golang-code-style","samber/cc-skills-golang/golang-testing","samber/cc-skills-golang/golang-error-handling","samber/cc-skills-golang/golang-design-patterns","samber/cc-skills-golang/golang-concurrency"]],
    ["back-rust","Serveur et API","Service Rust","backend",["affaan-m/ecc/rust-testing","affaan-m/ecc/rust-patterns","wshobson/agents/rust-async-patterns","apollographql/skills/rust-best-practices","jeffallan/claude-skills/rust-engineer","leonardomso/rust-skills/rust-skills"]],
    ["back-rails","Serveur et API","Application Ruby on Rails","backend",["affaan-m/ecc/rails-patterns","affaan-m/ecc/rails-security","midudev/autoskills/ruby-on-rails-best-practices","mindrally/skills/ruby-rails","pproenca/dot-skills/rails-hotwire"]],
    ["microservices","Serveur et API","Microservices et événements","backend",["wshobson/agents/microservices-patterns","wshobson/agents/saga-orchestration","rohitg00/awesome-claude-code-toolkit/microservices-design","zxkane/aws-skills/aws-serverless-eda"]],
    ["webhooks","Serveur et API","Intégrations et webhooks","backend",["jezweb/claude-skills/stripe-payments","aj-geddes/useful-ai-prompts/webhook-integration"]],
    ["base-postgres","Données","Base Postgres ou Supabase","database",["supabase/agent-skills/supabase-postgres-best-practices","prisma/skills/prisma-postgres-setup","neondatabase/agent-skills/neon-postgres","supabase/agent-skills/supabase","prisma/skills/prisma-postgres-upgrade"]],
    ["base-nosql","Données","Base MongoDB ou Redis","database",["mongodb/agent-skills/mongodb-connection","mongodb/agent-skills/mongodb-query-optimizer","mongodb/agent-skills/mongodb-search-and-ai","redis/agent-skills/redis-core"]],
    ["migration-base","Données","Migration de base de données","database",["affaan-m/ecc/database-migrations","wshobson/agents/database-migration"]],
    ["analyse-donnees","Données","Analyse de données","data",["jeffallan/claude-skills/pandas-pro","davila7/claude-code-templates/senior-data-scientist","mindrally/skills/data-analysis-jupyter","mindrally/skills/pandas-best-practices","mindrally/skills/data-analyst"]],
    ["rapport-tableur","Données","Rapport ou tableur","documents",["anthropics/skills/xlsx","wshobson/agents/startup-financial-modeling","claude-office-skills/skills/xlsx-manipulation","claude-office-skills/skills/financial-modeling"]],
    ["dataviz","Données","Graphiques et visualisation","data",["openai/plugins/d3-data-visualization","community-access/accessibility-agents/data-visualization-accessibility","lyndonkl/claude/d3-visualization","calesthio/generative-media-skills/d3-animated-data-visualization","ntcoding/claude-skillz/data-visualization"]],
    ["pipeline-data","Données","Pipeline de données (ETL)","data",["wshobson/agents/airflow-dag-patterns","wshobson/agents/dbt-transformation-patterns","davila7/claude-code-templates/senior-data-engineer","astronomer/agents/authoring-dags","astronomer/agents/testing-dags"]],
    ["scraping","Données","Collecte de pages web","data",["firecrawl/cli/firecrawl-scrape","firecrawl/skills/firecrawl-build-scrape","apify/agent-skills/apify-ultimate-scraper","firecrawl/skills/firecrawl-scrape","parcadei/continuous-claude-v3/firecrawl-scrape"]],
    ["modele-ml","Données","Modèle d’apprentissage","data",["midudev/autoskills/machine-learning","beita6969/scienceclaw/scikit-learn-ml","ericrisco/rsc-harness/machine-learning","aj-geddes/useful-ai-prompts/ml-model-training"]],
    ["recherche-sci","Données","Recherche scientifique","data",["k-dense-ai/scientific-agent-skills/literature-review","bytedance/deer-flow/academic-paper-review","davila7/claude-code-templates/literature-review","kalarislabs/research-agent-skills/bgpt-paper-search","leonchaox/qinyan-academic-skills/literature-review"]],
    ["agent-ia","IA","Agent IA","ia",["anthropics/skills/mcp-builder","affaan-m/ecc/eval-harness","wshobson/agents/prompt-engineering-patterns","langchain-ai/langchain-skills/langchain-build-agent"]],
    ["chatbot","IA","Chatbot ou assistant","ia",["vercel/ai-elements/ai-elements","patternsdev/skills/ai-ui-patterns","vercel-labs/chat-sdk-form-bot/chat-sdk"]],
    ["rag","IA","Recherche dans vos documents (RAG)","ia",["wshobson/agents/rag-implementation","wshobson/agents/hybrid-search-implementation","redis/agent-skills/redis-search","giuseppe-trisciuoglio/developer-kit/chunking-strategy"]],
    ["serveur-mcp","IA","Serveur MCP","ia",["anthropics/skills/mcp-builder","alirezarezvani/claude-skills/mcp-server-builder","composiohq/awesome-claude-skills/mcp-builder","jezweb/claude-skills/mcp-builder","mcp-use/skills/mcp-builder"]],
    ["prompt-eval","IA","Prompts et évaluation","ia",["github/awesome-copilot/ai-prompt-engineering-safety-review","wshobson/agents/prompt-engineering-patterns","wshobson/agents/llm-evaluation","neolabhq/context-engineering-kit/prompt-engineering","giuseppe-trisciuoglio/developer-kit/prompt-engineering"]],
    ["creer-skill","IA","Créer un skill","ia",["anthropics/skills/skill-creator","softaworks/agent-toolkit/command-creator"]],
    ["image-video-ia","IA","Images et vidéos générées","ia",["remotion-dev/skills/remotion-create","remotion-dev/skills/remotion-studio","affaan-m/ecc/remotion-video-creation","iart-ai/motion-design-skills/remotion-video"]],
    ["voix","IA","Voix et transcription","ia",["google-gemini/gemini-skills/gemini-api-dev","openmontageinc/openmontage/azure-speech-to-text","davila7/claude-code-templates/voice-ai-development","openrouterteam/skills/openrouter-stt","deepgram/deepgram-js-sdk/deepgram-js-speech-to-text","noizai/skills/speech-to-text"]],
    ["tests-e2e","Qualité","Tests de bout en bout","tests",["affaan-m/ecc/e2e-testing","wshobson/agents/e2e-testing-patterns","clerk/skills/clerk-testing","jeffallan/claude-skills/playwright-expert","fugazi/test-automation-skills-agents/playwright-e2e-testing","asyrafhussin/agent-skills/e2e-playwright-testing"]],
    ["tests-unitaires","Qualité","Tests unitaires et TDD","tests",["mattpocock/skills/tdd","obra/superpowers/test-driven-development","addyosmani/agent-skills/test-driven-development","wshobson/agents/python-testing-patterns","antfu/skills/vitest","wshobson/agents/javascript-testing-patterns"]],
    ["revue-code","Qualité","Revue de code","tests",["obra/superpowers/requesting-code-review","mattpocock/skills/code-review","obra/superpowers/receiving-code-review","addyosmani/agent-skills/code-review-and-quality","bmad-code-org/bmad-method/bmad-code-review"]],
    ["debogage","Qualité","Débogage","tests",["obra/superpowers/systematic-debugging","anthropics/skills/webapp-testing","addyosmani/agent-skills/debugging-and-error-recovery"]],
    ["performance","Qualité","Vitesse et performance","tests",["cloudflare/skills/web-perf","sickn33/agentic-awesome-skills/web-performance-optimization","dembrandt/dembrandt-skills/performance-and-web-vitals","plugin87/ux-ui-agent-skills/performance","secondsky/claude-skills/web-performance-optimization","giuseppe-trisciuoglio/developer-kit/nextjs-performance"]],
    ["accessibilite","Qualité","Accessibilité","ux",["jakubkrehel/skills/better-accessibility","wshobson/agents/accessibility-compliance","addyosmani/agent-skills/accessibility-engineering","wshobson/agents/wcag-audit-patterns","anthropics/knowledge-work-plugins/accessibility-review"]],
    ["refactoring","Qualité","Refonte de code existant","methode",["wondelai/skills/refactoring-patterns","wondelai/skills/working-with-legacy-code","wondelai/skills/architecture-optimization"]],
    ["audit-securite","Qualité","Audit de sécurité","securite",["addyosmani/agent-skills/security-and-hardening","onewave-ai/claude-skills/code-review-pro"]],
    ["rgpd","Qualité","Conformité et RGPD","securite",["github/awesome-copilot/gdpr-compliant","wshobson/agents/gdpr-data-handling","alirezarezvani/claude-skills/gdpr-dsgvo-expert","davila7/claude-code-templates/gdpr-dsgvo-expert","phuryn/pm-skills/privacy-policy"]],
    ["docker","Mise en ligne","Docker et conteneurs","devops",["affaan-m/ecc/docker-patterns","github/awesome-copilot/multi-stage-dockerfile","docker/skills/docker-compose-patterns"]],
    ["kubernetes","Mise en ligne","Kubernetes","devops",["affaan-m/ecc/kubernetes-patterns","wshobson/agents/gitops-workflow","aws/agent-toolkit-for-aws/aws-containers","wshobson/agents/helm-chart-scaffolding"]],
    ["ci-cd","Mise en ligne","Intégration continue","devops",["github/awesome-copilot/create-github-action-workflow-specification","wshobson/agents/github-actions-templates"]],
    ["infra-code","Mise en ligne","Infrastructure en code","devops",["wshobson/agents/terraform-module-library","hashicorp/agent-skills/terraform-style-guide","hashicorp/agent-skills/terraform-test","hashicorp/agent-skills/terraform-stacks","hashicorp/agent-skills/terraform-search-import"]],
    ["cloud-aws","Mise en ligne","Cloud AWS, Azure ou GCP","devops",["microsoft/azure-skills/azure-ai","microsoft/azure-skills/azure-storage","microsoft/azure-skills/azure-resource-lookup","aws/agent-toolkit-for-aws/aws-containers","wshobson/agents/terraform-module-library"]],
    ["hebergement-edge","Mise en ligne","Vercel ou Cloudflare","devops",["cloudflare/skills/nextjs-on-cloudflare","vercel-labs/agent-skills/deploy-to-vercel","cloudflare/skills/workers-profiling","cloudflare/skills/workers-development"]],
    ["supervision","Mise en ligne","Surveillance et alertes","devops",["samber/cc-skills-golang/golang-observability","getsentry/sentry-for-ai/sentry-sdk-setup","getsentry/sentry-for-ai/sentry-node-sdk","grafana/skills/dashboarding","tech-leads-club/agent-skills/sentry","omer-metin/skills-for-antigravity/observability"]],
    ["design-system","Design","Design system","ux",["nextlevelbuilder/ui-ux-pro-max-skill/design-system","google-labs-code/stitch-skills/design-md","wshobson/agents/tailwind-design-system","arvindrk/extract-design-system/extract-design-system"]],
    ["maquette-figma","Design","De Figma au code","ux",["figma/mcp-server-guide/figma-code-connect","figma/mcp-server-guide/figma-generate-design","figma/mcp-server-guide/figma-generate-library"]],
    ["marque","Design","Identité de marque","ux",["kostja94/marketing-skills/branding","arnabbagxd/brand-building-skills/brand-voice","leonxlnx/imagegen-skills/brandkit","travisjneuman/.claude/brand-identity","claude-office-skills/skills/brand-guidelines-generator"]],
    ["design-ux","Design","Parcours et recherche utilisateur","ux",["wondelai/skills/lean-ux","alirezarezvani/claude-skills/ux-researcher-designer","rampstackco/claude-skills/ux-research","content-designer/ux-writing-skill/ux-writing","cuellarfr/design-skills/ux-research"]],
    ["boutique","Vente et contenu","Boutique en ligne","ecommerce",["shopify/shopify-ai-toolkit/shopify-storefront-graphql","shopify/shopify-ai-toolkit/shopify-use-shopify-cli","shopify/shopify-ai-toolkit/shopify-liquid","shopify/shopify-ai-toolkit/shopify-dev","shopify/shopify-ai-toolkit/shopify-custom-data"]],
    ["paiement","Vente et contenu","Paiement et abonnements","ecommerce",["wshobson/agents/stripe-integration","alirezarezvani/claude-skills/stripe-integration-expert","jezweb/claude-skills/stripe-payments","secondsky/claude-skills/payment-gateway-integration"]],
    ["seo","Vente et contenu","Référencement (SEO)","marketing",["coreyhaines31/marketingskills/seo-audit","coreyhaines31/marketingskills/site-architecture","coreyhaines31/marketingskills/schema","coreyhaines31/marketingskills/programmatic-seo","coreyhaines31/marketingskills/ai-seo","firecrawl/firecrawl-workflows/firecrawl-seo-audit"]],
    ["redaction","Vente et contenu","Rédaction et articles","marketing",["coreyhaines31/marketingskills/copywriting","coreyhaines31/marketingskills/copy-editing","coreyhaines31/marketingskills/content-strategy","miqdadbadjuber/anti-slop/antislop-copywriting"]],
    ["emailing","Vente et contenu","E-mails et newsletters","marketing",["coreyhaines31/marketingskills/emails","resend/react-email/react-email","claude-office-skills/skills/email-marketing"]],
    ["reseaux-sociaux","Vente et contenu","Réseaux sociaux","marketing",["jimliu/baoyu-skills/baoyu-xhs-images","samber/cc-skills/linkedin-ghostwriting"]],
    ["publicite","Vente et contenu","Publicité en ligne","marketing",["coreyhaines31/marketingskills/ads","agricidaniel/claude-ads/ads","agricidaniel/claude-ads/ads-creative","agricidaniel/claude-ads/ads-audit","agricidaniel/claude-ads/ads-budget"]],
    ["presentation","Documents","Présentation","documents",["anthropics/skills/pptx","minimax-ai/skills/pptx-generator","gabberflast/academic-pptx-skill/academic-pptx","zarazhangrui/frontend-slides/frontend-slides"]],
    ["document-word","Documents","Document Word ou PDF","documents",["anthropics/skills/pdf","anthropics/skills/docx","claude-office-skills/skills/pdf-extraction"]],
    ["jeu-2d-3d","Jeux et 3D","Jeu vidéo","desktop-jeu",["gamedev-skills/awesome-gamedev-agent-skills/router","wshobson/agents/unity-ecs-patterns","jeffallan/claude-skills/game-developer","scenario-labs/skills/scenario-game-assets"]],
    ["scene-3d","Jeux et 3D","Scène 3D dans le navigateur","desktop-jeu",["cloudai-x/threejs-skills/threejs-animation","cloudai-x/threejs-skills/threejs-fundamentals","cloudai-x/threejs-skills/threejs-geometry","cloudai-x/threejs-skills/threejs-lighting","freshtechbro/claudedesignskills/threejs-webgl"]],
    ["blockchain","Domaines spécialisés","Blockchain et contrats","backend",["wshobson/agents/solidity-security","wshobson/agents/web3-testing","trailofbits/skills/entry-point-analyzer","elementalsouls/claude-bughunter/web3-audit","mindrally/skills/solidity","pashov/skills/solidity-auditor"]],
    ["embarque-iot","Domaines spécialisés","Embarqué et objets connectés","backend",["alirezarezvani/claude-skills/embedded-iot-mentor","actionbook/rust-skills/domain-embedded","magnus919/agent-skills/esp32-development","travisjneuman/.claude/embedded-iot"]],
    ["domotique","Domaines spécialisés","Domotique","backend",["aahl/skills/mcp-hass","sammcj/agentic-coding/home-assistant","claude-office-skills/skills/home-assistant-automation"]],
    ["automatisation","Domaines spécialisés","Automatisation de tâches","methode",["davila7/claude-code-templates/workflow-automation","proffesor-for-testing/agentic-qe/n8n-workflow-testing-fundamentals","sundial-org/awesome-openclaw-skills/n8n-workflow-automation"]],
    ["cahier-charges","Méthode","Cahier des charges et plan","methode",["mattpocock/skills/to-spec","bmad-code-org/bmad-method/bmad-brainstorming","anthropics/knowledge-work-plugins/product-brainstorming","sickn33/agentic-awesome-skills/brainstorming","nexu-io/open-design/brainstorming","snarktank/ralph/prd","asyrafhussin/agent-skills/prd-writing"]],
    ["git-equipe","Méthode","Git et travail d’équipe","methode",["addyosmani/agent-skills/git-workflow-and-versioning","github/awesome-copilot/git-commit"]],
    ["documentation","Méthode","Documentation d’un projet","methode",["anthropics/skills/doc-coauthoring","mattpocock/skills/perfect-docs","anthropics/knowledge-work-plugins/documentation"]],
    ["gestion-projet","Méthode","Gestion de projet","methode",["rampstackco/claude-skills/integration-orchestrator","seb1n/awesome-ai-agent-skills/project-management"]]
  ];
  /* catalogue:fin */

  var HAND = {
    'page-web': ['Une page en HTML et CSS, sans framework.', 'vitrine html nsp design', '=web-design|=html|=frontend-design|=design-taste-frontend|=ui-ux-pro-max', 'page web|web page|simple page|page html|une page|one page|page statique|site internet|formulaire|formulaire de contact|sondage|questionnaire|quiz'],
    'landing-page': ['Une page unique pour présenter une offre et faire agir le visiteur.', 'landing nsp nsp design,contenu', '=landing|=cro|conversion|=frontend-design|=design-taste-frontend|=ui-ux-pro-max', 'landing page|lp|page d’atterrissage|page de vente|page produit|one pager|squeeze page'],
    'site-vitrine': ['Quelques pages pour présenter une entreprise, un commerce ou un artisan.', 'vitrine nsp nsp design', '=frontend-design|=design-taste-frontend|=ui-ux-pro-max', 'site vitrine|site d’entreprise|site de resto|site restaurant|site artisan|business website|corporate site|site pro|site internet|site web|site d’association'],
    'portfolio': ['Montrer vos réalisations avec une mise en page soignée.', 'vitrine nsp nsp design', 'portfolio|awwwards|=frontend-design|=design-taste-frontend|=ui-ux-pro-max', 'portfolio|book|cv en ligne|site personnel|personal website|showcase|resume builder|cv'],
    'blog': ['Publier des articles et les faire trouver.', 'blog nsp nsp contenu', '=blog', 'blog|magazine|journal en ligne|articles|media en ligne|news site'],
    'site-doc': ['Documenter un produit ou une bibliothèque, avec navigation et recherche.', 'vitrine nsp nsp contenu', 'vitepress|docusaurus|mintlify', 'site de documentation|docs site|documentation site|docusaurus|mintlify|vitepress|centre d’aide'],
    'site-evenement': ['Annoncer un lancement, une conférence ou une fête, avec inscription.', 'landing nsp nsp design,contenu', '=launch|=event|=frontend-design|=design-taste-frontend|=ui-ux-pro-max', 'page evenement|event page|launch page|page de lancement|conference|mariage|coming soon|teaser'],
    'wordpress': ['Thèmes, blocs et extensions pour un site WordPress.', 'wordpress nsp nsp', 'wordpress|woocommerce|=wp', 'wordpress|wp|theme wordpress|plugin wordpress|gutenberg|elementor|woocommerce'],
    'webflow-framer': ['Composer ou automatiser un site dans Webflow ou Framer.', 'vitrine nsp nsp design', 'webflow|=framer', 'webflow|framer|no code site|site sans code'],
    'multilingue': ['Traduire un site et gérer les langues, les dates et les formats.', 'webapp nsp nsp contenu', 'i18n|localization|localisation', 'site multilingue|traduction|traduire un site|i18n|internationalisation|localization|plusieurs langues'],
    'refonte': ['Reprendre le design et l’ergonomie d’un site qui existe.', 'vitrine nsp nsp design', 'redesign|=audit|=frontend-design|=design-taste-frontend|=ui-ux-pro-max|=web-design', 'refonte de site|redesign|moderniser un site|refaire mon site|relooking|ui audit'],

    'front-react': ['Composants, état et rendu avec React.', 'react nsp nsp', '=react', 'front react|react|reactjs|composants react|spa react|vite react'],
    'front-next': ['Routes, rendu côté serveur et cache avec Next.js.', 'next nsp nsp', 'next.js|nextjs', 'front next|nextjs|next.js|app router|react ssr'],
    'front-vue': ['Interface en Vue 3, avec ou sans Nuxt.', 'vue nsp nsp', '=vue|nuxt', 'front vue|vuejs|vue.js|nuxt|front nuxt'],
    'front-svelte': ['Interface en Svelte ou SvelteKit.', 'nsp nsp nsp', 'svelte|sveltekit', 'front svelte|svelte|sveltekit'],
    'front-angular': ['Application Angular, et passage d’une version à l’autre.', 'nsp nsp nsp', '=angular', 'front angular|angular|angularjs'],
    'front-astro': ['Site rapide orienté contenu avec Astro.', 'nsp nsp nsp', '=astro', 'front astro|astro|site statique|static site generator'],
    'tailwind': ['Composants avec Tailwind CSS et shadcn/ui.', 'react nsp nsp', 'tailwind|shadcn', 'tailwind|shadcn|shadcn ui|front tailwind|radix|composants ui|css utilitaire'],
    'dashboard': ['Tableaux, filtres et graphiques dans un panneau d’administration.', 'nsp nsp nsp', 'dashboard|admin panel', 'dashboard|tableau de bord|back office|admin panel|panneau d’administration|console admin'],
    'animation-web': ['Animations et effets au défilement avec GSAP ou Motion.', 'anim css nsp', 'gsap|=scrolltrigger', 'animation|animations web|gsap|scroll|parallax|defilement|motion|framer motion|transitions'],
    'pwa': ['Un site installable, utilisable hors ligne.', 'nsp nsp nsp', 'pwa|progressive web|service worker', 'pwa|progressive web app|application installable|hors ligne|offline|service worker'],
    'extension-navigateur': ['Extension pour Chrome, Firefox ou Edge.', 'nsp nsp nsp', 'chrome extension|chrome-extensions|browser extension|crxjs', 'extension chrome|chrome extension|extension firefox|browser extension|extension navigateur|addon|plugin navigateur'],

    'saas': ['Comptes, organisations, abonnements : un service en ligne complet.', 'nsp nsp nsp', 'saas|multi-tenant', 'saas|logiciel en ligne|abonnement|multi tenant|startup|micro saas|application web', 'backend'],
    'outil-interne': ['Un écran de gestion pour une équipe, sans vitrine.', 'nsp nsp nsp', 'internal tool|low-code|=admin', 'outil interne|internal tool|back office|outil metier|retool|application d’entreprise|absences|conges|stocks|inventaire', 'frontend'],
    'crm': ['Suivre des clients, des ventes et des relances.', 'nsp nsp nsp', '=crm|pipedrive|hubspot', 'crm|gestion de clients|gestion commerciale|suivi des ventes|pipeline commercial|prospects|pipedrive|hubspot', 'backend'],
    'reservation': ['Créneaux, calendrier et confirmations de rendez-vous.', 'nsp nsp nsp', 'booking|calendar|scheduling|appointment', 'reservation|prise de rendez-vous|rdv|booking|calendrier|planning|agenda|calendly|reserver une table|planning', 'backend'],
    'marketplace': ['Plusieurs vendeurs, des paiements partagés entre eux.', 'stripe card nsp', 'marketplace|=connect', 'marketplace|place de marche|multi vendeurs|plateforme de vente|stripe connect|leboncoin'],
    'temps-reel': ['Messagerie, présence et mises à jour en direct.', 'nsp nsp nsp', '=websocket|=realtime|=real-time', 'chat|temps reel|realtime|websocket|messagerie|notifications en direct|collaboratif|forum|communaute', 'backend'],
    'auth': ['Inscription, connexion, sessions et double authentification.', 'auth nsp nsp', 'authentication|oauth|better-auth|clerk', 'authentification|connexion|login|comptes utilisateurs|sign in|signup|oauth|2fa|mot de passe|better auth|clerk'],

    'app-ios': ['Application native avec Swift et SwiftUI.', 'ios swift design', 'swiftui|=ios', 'app iphone|appli iphone|application ios|ipad|swiftui|app ios|application apple mobile'],
    'app-android': ['Application native avec Kotlin et Jetpack Compose.', 'android nsp nsp', '=android|jetpack|compose', 'app android|appli android|application android|kotlin|jetpack compose|play store app'],
    'app-react-native': ['Une application iOS et Android en JavaScript.', 'multi rn nsp', 'react-native|react native|expo', 'react native|expo|appli mobile javascript|application mobile react|app cross platform'],
    'app-flutter': ['Une application iOS et Android avec Flutter et Dart.', 'multi flutter nsp', 'flutter', 'flutter|dart|application flutter|appli flutter'],
    'kmp': ['Partager le code Kotlin entre Android et iOS.', 'multi nsp archi', 'kotlin multiplatform|multiplatform', 'kotlin multiplatform|kmp|compose multiplatform|kmm'],
    'app-store': ['Fiche, captures et envoi sur l’App Store et Google Play.', 'nsp nsp nsp', '=aso|app store', 'publication app store|app store|google play|play store|aso|publier une application|soumission|testflight'],
    'montre-widget': ['Widgets d’écran d’accueil et applications pour montre.', 'nsp nsp nsp', 'widgetkit|watchos|=widget|wear', 'widget|montre|apple watch|watchos|wear os|activite en direct|live activity|smartwatch'],

    'app-macos': ['Application native pour Mac avec SwiftUI ou AppKit.', 'bureau macos swiftui ui', 'macos|appkit|swiftui', 'application mac os|mac os|macos|app mac|appli mac|logiciel mac|appkit|application apple bureau', 'app'],
    'app-windows': ['Application native Windows avec WinUI ou WPF.', 'bureau windows nsp ui', 'winui|=wpf|=windows', 'application windows|app windows|logiciel windows|winui|wpf|exe|desktop windows', 'app'],
    'app-linux': ['Application de bureau Linux avec Qt ou GTK.', 'bureau linux nsp ui', '=linux|=qt|gtk', 'application linux|app linux|logiciel linux|gtk|qt|qml|desktop linux', 'app'],
    'app-electron': ['Une application de bureau en HTML et JavaScript, avec Electron.', 'bureau multi electron ui', 'electron', 'electron|application de bureau javascript|desktop app electron', 'app'],
    'app-tauri': ['Une application de bureau légère avec Tauri et Rust.', 'bureau multi nsp ui', '=tauri', 'tauri|application de bureau rust|desktop app tauri', 'app'],
    'outil-cli': ['Une commande à lancer dans le terminal, ou un script.', 'cli multi nsp archi', '=cli|command line|=bash', 'cli|ligne de commande|command line tool|outil terminal|script shell|bash|console'],
    'extension-vscode': ['Ajouter des commandes et des vues à VS Code.', 'bureau multi nsp ui', 'vscode|vs code', 'extension vscode|vs code|visual studio code|plugin vscode|extension editeur'],

    'api-rest': ['Routes, formats, erreurs et versions d’une API HTTP.', 'nsp rest archi', 'rest|api design|api-design', 'api|api rest|rest api|web service|endpoint|backend http'],
    'graphql': ['Schéma, requêtes et résolveurs GraphQL.', 'nsp graphql nsp', 'graphql', 'graphql|api graphql|apollo'],
    'back-node': ['Serveur en JavaScript ou TypeScript avec Node, NestJS ou Fastify.', 'node nsp nsp', 'node.js|nodejs|nestjs|fastify', 'serveur node|nodejs|node.js|nestjs|express|fastify|backend javascript|backend typescript'],
    'back-python': ['Serveur web avec FastAPI ou Django.', 'python nsp nsp', 'fastapi|django', 'serveur python|backend python|fastapi|django|flask'],
    'back-php': ['Serveur PHP avec Laravel ou Symfony.', 'nsp nsp nsp', 'laravel|symfony|=php', 'php|laravel|symfony|serveur php|backend php'],
    'back-java': ['Serveur Java avec Spring Boot.', 'java nsp nsp', 'spring boot|springboot|java', 'java|spring|spring boot|serveur java|backend java'],
    'back-dotnet': ['Serveur C# avec ASP.NET Core.', 'nsp nsp nsp', 'dotnet|aspnet|csharp', 'dotnet|.net|asp.net|c#|csharp|serveur .net|backend .net'],
    'back-go': ['Service écrit en Go.', 'go nsp nsp', 'golang', 'go|golang|service go|backend go'],
    'back-rust': ['Service écrit en Rust.', 'rust nsp nsp', '=rust|tokio', 'rust|service rust|backend rust|tokio|axum'],
    'back-rails': ['Application web avec Ruby on Rails.', 'nsp nsp nsp', '=rails|ruby', 'rails|ruby on rails|ruby|backend ruby'],
    'microservices': ['Découper en services qui communiquent par événements.', 'nsp nsp archi', 'microservices|event-driven|=saga', 'microservices|micro services|evenements|event driven|architecture distribuee|kafka|file de messages|queue'],
    'webhooks': ['Recevoir et envoyer des événements entre services.', 'nsp nsp nsp', 'webhook|webhooks', 'webhooks|integrations|connecter des services|callback|api tierce'],

    'base-postgres': ['Schéma, requêtes et accès avec PostgreSQL ou Supabase.', 'postgres nsp nsp', 'postgres|postgresql|supabase', 'postgres|postgresql|supabase|base de donnees|base de donnees sql|neon|base postgres'],
    'base-nosql': ['Documents, cache et recherche avec MongoDB ou Redis.', 'mongo nsp nsp', 'mongodb|redis', 'mongodb|mongo|redis|nosql|base de documents|cache'],
    'migration-base': ['Changer de schéma ou de base sans couper le service.', 'nsp nsp migr', 'database migration|database-migration|database migrations', 'migration de base|migrer une base|database migration|changer de schema|zero downtime|sauvegarder ma base de donnees'],
    'analyse-donnees': ['Explorer et nettoyer des données avec Python.', 'csv python graph stats', 'pandas|data analysis', 'analyse de donnees|data analysis|pandas|jupyter|notebook|statistiques|data analyst|analyser un csv'],
    'rapport-tableur': ['Classeurs Excel, modèles financiers et rapports chiffrés.', 'xlsx create nsp', 'xlsx|financial model|spreadsheet', 'excel|tableur|xlsx|rapport|modele financier|feuille de calcul|google sheets|budget|tableau excel'],
    'dataviz': ['Choisir et dessiner des graphiques lisibles.', 'csv nsp graph viz', 'dataviz|data visualization|=d3', 'graphiques|visualisation|dataviz|charts|d3|courbes|infographie de donnees'],
    'pipeline-data': ['Extraire, transformer et charger des données, à heure fixe.', 'api nsp dash auto', '=etl|=dbt|airflow', 'etl|pipeline de donnees|data pipeline|dbt|airflow|entrepot de donnees|data engineering'],
    'scraping': ['Récupérer le contenu de pages web de façon structurée.', 'nsp nsp nsp', 'scraping|scrape|crawl|firecrawl', 'scraping|web scraping|collecte de pages|crawler|extraire un site|aspirer un site|firecrawl|apify|scraper|scraper un site|comparer les prix|concurrents|veille|surveiller des prix', 'backend'],
    'modele-ml': ['Entraîner et évaluer un modèle de prédiction.', 'csv python modele stats', 'machine learning|machine-learning|scikit', 'machine learning|apprentissage|modele predictif|ml|deep learning|pytorch|scikit learn|prediction'],
    'recherche-sci': ['Chercher des articles, les lire et en faire la synthèse.', 'nsp nsp nsp', 'literature review|literature-review|academic', 'recherche scientifique|revue de litterature|literature review|articles scientifiques|these|memoire|publication academique', 'documents'],

    'agent-ia': ['Un agent qui enchaîne des actions avec des outils.', 'agent nsp nsp', 'langchain|agent development|=agentic', 'agent ia|ai agent|agent autonome|langgraph|langchain|assistant qui agit'],
    'chatbot': ['Une interface de conversation branchée sur un modèle.', 'app aisdk nsp', 'chatbot|chat sdk|ai-elements', 'chatbot|assistant|bot de discussion|chat ia|support client automatique|robot discord|bot discord|bot telegram|bot slack'],
    'rag': ['Répondre à partir de vos propres documents.', 'rag nsp nsp', '=rag|retrieval|vector', 'rag|recherche dans vos documents|recherche documentaire|embeddings|base vectorielle|semantic search|chercher dans des pdf'],
    'serveur-mcp': ['Donner un outil de plus à vos agents avec le protocole MCP.', 'mcp nsp nsp', '=mcp', 'serveur mcp|mcp|model context protocol|mcp server|outil pour claude'],
    'prompt-eval': ['Écrire des consignes et mesurer la qualité des réponses.', 'nsp nsp prompt,eval', 'prompt engineering|llm evaluation', 'prompts|prompt engineering|evaluation de modele|evals|llm evaluation|ecrire un prompt'],
    'creer-skill': ['Écrire votre propre skill ou commande pour un agent.', 'nsp nsp nsp', 'skill-creator|skill creator|command-creator', 'creer un skill|skill creator|ecrire un skill|skill claude|commande personnalisee|slash command'],
    'image-video-ia': ['Créer des images et des vidéos, ou monter des vidéos en code.', 'nsp nsp nsp', 'remotion|image generation|video generation', 'images ia|video ia|generation d’images|remotion|montage video|generer une video|text to image|video|faire une video'],
    'voix': ['Transcrire la parole et faire parler une application.', 'nsp nsp nsp', '=speech-to-text|=speech to text|=transcription|=voice', 'voix|transcription|speech to text|text to speech|tts|stt|reconnaissance vocale|audio en texte|sous titres|podcast|sous-titres|reunions|enregistrement audio'],

    'tests-e2e': ['Tester le parcours complet dans un vrai navigateur.', 'e2e web nsp', 'playwright|=e2e', 'tests e2e|tests de bout en bout|end to end|playwright|cypress|test navigateur|tester mon site'],
    'tests-unitaires': ['Écrire les tests d’abord, avec Vitest, Jest ou pytest.', 'tdd nsp nsp', 'tdd|test-driven|vitest|=jest', 'tests unitaires|unit tests|tdd|test driven|vitest|jest|pytest|ecrire des tests'],
    'revue-code': ['Relire un changement avant de le fusionner.', 'review nsp nsp', 'code review|code-review', 'revue de code|code review|relire une pull request|review de pr|relecture'],
    'debogage': ['Trouver la cause d’un bogue avant de corriger.', 'debug nsp nsp', 'debugging|=debug', 'debogage|debugging|bug|bogue|erreur|ca ne marche pas|corriger un bug|stack trace|fix my code|reparer un bug|corriger mon code|plante|plantage|crash'],
    'performance': ['Mesurer puis réduire le temps de chargement.', 'nsp web nsp', 'web performance|web-perf|core web vitals|=performance', 'performance|vitesse|optimisation|site lent|core web vitals|lighthouse|temps de chargement|code lent|rapide|plus rapide|accelerer|lenteur|ralentit'],
    'accessibilite': ['Rendre une interface utilisable au clavier et au lecteur d’écran.', 'a11y nsp nsp', 'accessibility|wcag|a11y', 'accessibilite|accessibility|a11y|wcag|lecteur d’ecran|rgaa|handicap'],
    'refactoring': ['Remettre au propre du code existant sans changer son comportement.', 'nsp archi', 'refactoring|refactor|legacy', 'refactoring|refonte de code|code legacy|nettoyer le code|dette technique|restructurer'],
    'audit-securite': ['Chercher les failles d’une application avant la mise en ligne.', 'audit nsp nsp', 'security-audit|security audit|owasp|hardening', 'audit de securite|security audit|owasp|failles|vulnerabilites|pentest|securiser mon application|securiser mon site|pirate|piratage|site pirate|virus|protéger mon site'],
    'rgpd': ['Données personnelles, consentement et politique de confidentialité.', 'audit nsp nsp', 'gdpr|=rgpd|privacy', 'rgpd|gdpr|conformite|donnees personnelles|vie privee|politique de confidentialite|cookies|cnil'],

    'docker': ['Construire des images et lancer des conteneurs.', 'nsp docker nsp', 'docker|dockerfile|docker-compose', 'docker|conteneurs|containers|dockerfile|docker compose|conteneuriser'],
    'kubernetes': ['Déployer et exploiter des services sur un cluster.', 'nsp k8s nsp', 'kubernetes|helm|k8s', 'kubernetes|k8s|helm|cluster|orchestration de conteneurs'],
    'ci-cd': ['Lancer les tests et livrer automatiquement à chaque changement.', 'nsp ci deploy', 'github actions|github-actions|ci/cd', 'ci cd|integration continue|deploiement continu|github actions|gitlab ci|pipeline de build'],
    'infra-code': ['Décrire l’infrastructure dans des fichiers, avec Terraform.', 'nsp nsp infra', 'terraform|bicep|infrastructure as code', 'terraform|infrastructure en code|iac|infrastructure as code|opentofu|pulumi'],
    'cloud-aws': ['Choisir et utiliser les services d’un grand fournisseur cloud.', 'nsp nsp nsp', '=aws|=azure|google-cloud', 'cloud|aws|azure|gcp|google cloud|amazon web services|heberger dans le cloud'],
    'hebergement-edge': ['Mettre un site en ligne sur Vercel ou Cloudflare.', 'nsp serverless deploy', 'deploy-to-vercel|cloudflare|wrangler', 'hebergement|vercel|cloudflare|mettre en ligne|site en ligne|deployer un site|workers|edge|netlify'],
    'supervision': ['Journaux, mesures et alertes pour savoir quand ça casse.', 'nsp nsp nsp', '=observability|=sentry|=monitoring', 'supervision|monitoring|surveillance|alertes|sentry|observabilite|logs|journaux|uptime'],

    'design-system': ['Couleurs, typographie et composants partagés par toute l’interface.', 'system css tokens', 'design-system|design system', 'design system|charte d’interface|design tokens|bibliotheque de composants|ui kit'],
    'maquette-figma': ['Passer d’une maquette Figma à du code, et retour.', 'system nsp nsp', '=figma', 'figma|maquette|de figma au code|figma to code|integrer une maquette|design to code'],
    'marque': ['Nom, ton, couleurs et règles d’une marque.', 'nsp nsp nsp', '', 'marque|identite de marque|branding|logo|charte graphique|brand guidelines|flyer|affiche|carte de visite'],
    'design-ux': ['Comprendre les utilisateurs et dessiner les parcours.', 'nsp nsp nsp', '', 'ux|parcours utilisateur|recherche utilisateur|user research|ergonomie|persona|wireframe'],

    'boutique': ['Catalogue, panier et commande pour vendre en ligne.', 'shopify card shop', 'shopify|storefront', 'boutique en ligne|e-commerce|ecommerce|e commerce|shop|vendre en ligne|shopify|magasin en ligne|site marchand|online store|online shop|vendre mes produits'],
    'paiement': ['Encaisser un paiement unique ou un abonnement.', 'stripe sub nsp', 'stripe|payment', 'paiement|stripe|abonnement|checkout|encaisser|carte bancaire|subscriptions|facturation'],
    'seo': ['Être trouvé sur Google et cité par les moteurs.', 'seo web audit', '=seo', 'seo|referencement|google|mots cles|etre mieux reference|search engine optimization'],
    'redaction': ['Écrire des pages et des articles qui se lisent.', 'content nsp edit', 'copywriting|content-strategy|copy-editing', 'redaction|rediger|copywriting|articles|contenu|ecrire des textes|content writing|livre|ecrire un livre|memoire|lettre|discours|scenario de film'],
    'emailing': ['E-mails transactionnels et newsletters qui arrivent.', 'email mail nsp', '=email|=emails|react-email', 'email|emailing|e-mail|newsletter|mailing|campagne mail|react email'],
    'reseaux-sociaux': ['Préparer des publications pour les réseaux sociaux.', 'content nsp nsp', 'social media|linkedin', 'reseaux sociaux|social media|linkedin|instagram|publications|community management|tweet'],
    'publicite': ['Préparer et vérifier des campagnes payantes.', 'nsp nsp nsp', '=ads', 'publicite|pub en ligne|ads|google ads|facebook ads|meta ads|campagne payante|sea'],

    'presentation': ['Créer des diapositives en PowerPoint ou en HTML.', 'pptx create nsp', 'pptx|slides|presentation', 'presentation|powerpoint|diapos|slides|pitch deck|keynote|diaporama|cours|formation|cours en ligne|support de cours|exposé'],
    'document-word': ['Produire et lire des fichiers Word et PDF.', 'pdf create nsp', '=docx|=pdf', 'word|pdf|docx|document|courrier|rapport pdf|contrat|contrat de location|contrat de travail|bail|extraire un pdf|facture|invoice|resumer un pdf|lettre de motivation|cv|devis|attestation'],

    'jeu-2d-3d': ['Un jeu en 2D ou 3D, avec Unity, Godot ou le navigateur.', 'nsp game nsp', '=unity|=godot|=game', 'jeu|jeu video|game|unity|godot|jeu 2d|jeu 3d|game dev|make a game'],
    'scene-3d': ['Afficher des objets en 3D dans une page avec Three.js.', 'three scene nsp', 'three.js|threejs|webgl', 'three js|threejs|webgl|scene 3d|3d dans le navigateur|modele 3d web'],

    'blockchain': ['Écrire et vérifier des contrats sur une chaîne.', 'nsp nsp nsp', 'solidity|web3|smart contract', 'blockchain|solidity|smart contract|web3|ethereum|crypto|nft'],
    'embarque-iot': ['Programmer des cartes et des objets connectés.', 'nsp nsp nsp', 'embedded|=esp32|=iot|arduino', 'embarque|iot|objets connectes|arduino|esp32|microcontroleur|raspberry pi|firmware'],
    'domotique': ['Automatiser une maison avec Home Assistant.', 'nsp nsp nsp', 'home assistant|home-assistant', 'domotique|home assistant|maison connectee|smart home|automatiser la maison'],
    'automatisation': ['Enchaîner des tâches répétitives, par exemple avec n8n.', 'nsp nsp', 'n8n|workflow automation|workflow-automation', 'automatisation|automatiser des taches|n8n|zapier|make|workflow|robot de taches'],

    'cahier-charges': ['Clarifier le besoin et écrire le plan avant de coder.', 'plan research', '=prd|brainstorming|=to-spec|=writing-plans', 'cahier des charges|specifications|prd|plan de projet|brainstorming|cadrage|idee de projet'],
    'git-equipe': ['Commits, branches et pull requests à plusieurs.', 'git nsp', '=git|git-workflow|git-commit', 'git|github|travail d’equipe|pull request|branches|commits|gitflow'],
    'documentation': ['Écrire le README, les guides et les décisions d’un projet.', 'docs nsp', 'documentation|doc-coauthoring', 'documentation|readme|guide utilisateur|adr|documenter un projet|docs'],
    'gestion-projet': ['Suivre les tâches et le travail d’une équipe.', 'nsp meeting', 'project management|project-management|=jira', 'gestion de projet|project management|linear|jira|taches|kanban|suivi d’equipe|scrum']
  };

  function slug(t) { return norm(t).replace(/ /g, '-'); }
  function norm(t) {
    return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9#]+/g, ' ').trim();
  }

  var families = [], seenFam = {};
  var list = CATALOG.map(function (row) {
    var id = row[0], fam = slug(row[1]), h = HAND[id] || ['', '', '', ''];
    if (!seenFam[fam]) { seenFam[fam] = true; families.push({ id: fam, t: T(row[1]) }); }
    var goal = h[4] || row[3], qs = ((SA.data.goals[goal] || {}).qs || []), vals = h[1].split(' '), ans = {};
    qs.forEach(function (q, i) { if (vals[i]) ans[q.id] = q.multi ? vals[i].split(',') : vals[i]; });
    var s = { id: id, fam: fam, t: T(row[2]), hint: h[0] ? T(h[0]) : '', goal: goal, ans: ans, kw: h[2] ? h[2].split('|') : [], syn: h[3] ? h[3].split('|') : [], picks: row[4] };
    /* Interface traduite : l'original français sert au classement (reco.js) et se cherche encore. */
    if (s.t !== row[2]) s.fr = [row[2], h[0]];
    return s;
  });
  var byId = {};
  list.forEach(function (s) { byId[s.id] = s; });

  /* ---------- recherche : titre, façons de le dire, famille, phrase, titres des objectifs ----------
     Sans accents ni casse, mots dans n'importe quel ordre. Les mots vides et les verbes courants ne comptent pas.
     Un résultat n'a pas besoin de tous les mots : classement par nombre de mots reconnus, puis par leur rareté, un mot
     du titre valant plus qu'un synonyme. Un mot présent tel quel dans les textes ne vaut que pour lui-même (pluriel
     compris) ; les autres valent pour un début de mot, ou, à défaut, à une faute près (dès 4 lettres ; deux dès 8). */
  var STOP = {};
  ('a ai au aux avec ce cette comme comment dans de des du elle en est et il je j l la le les ma me mes mon ne nos notre ' +
   'on ou par pas pour qu que qui sa se ses son sur un une vos votre d s c n y ' +
   'faire fais fait creer cree fabriquer construire developper realiser ajouter mettre avoir reparer ecrire envoyer ' +
   'veux voudrais souhaite aimerais besoin peux pouvoir soit ete etre plus gerer organiser ' +
   'the an i my our your to of for with in is it how do make build create fix write send want need').split(' ').forEach(function (w) { STOP[w] = 1; });
  /* Au-delà de ce nombre de textes, un mot est « vague » : seul, il ne désigne aucun projet. */
  var VAGUE = 8;

  /* Mots d'un texte, plus la forme collée des mots composés (« e-commerce » → « ecommerce », « next.js » → « nextjs »). */
  function words(t) {
    var out = norm(t).split(' ');
    String(t).split(/\s+/).forEach(function (chunk) {
      var n = norm(chunk);
      if (n.indexOf(' ') > -1) out.push(n.replace(/ /g, ''));
    });
    return out.filter(Boolean);
  }

  /* Distance d'édition avec inversion de deux lettres voisines comptée pour une faute. */
  function distance(a, b) {
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) { d[0][j] = j; }
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }

  var docs = null;
  function doc(type, id, title, fields) {
    return { type: type, id: id, title: norm(title), phrases: fields[1].concat([title]).map(norm), fam: norm(fields[2] || ''), words: [
      [words(title), 4], [words(fields[1].join(' ')), 3], [words(fields[2] || ''), 2], [words(fields[0] || ''), 1]
    ] };
  }
  function build() {
    if (docs) return docs;
    docs = list.map(function (s) {
      var f = families.filter(function (x) { return x.id === s.fam; })[0];
      return doc('scenario', s.id, s.t, [s.hint, s.fr ? s.syn.concat(s.fr[0]) : s.syn, f.t]);
    });
    Object.keys(SA.data.goals).forEach(function (g) { docs.push(doc('goal', g, SA.data.goals[g].title, ['', [], ''])); });
    return docs;
  }

  function stem(w) { return w.length > 3 ? w.replace(/[sx]$/, '') : w; }

  /* Accord d'un mot cherché avec un document : { q: 3 égal, 2 début, 1 faute, 0 rien ; w: poids du champ }.
     kind : la seule sorte d'accord admise pour ce mot. */
  function match(token, d, kind) {
    var best = 0, weight = 0;
    var max = token.length >= 8 ? 2 : token.length >= 4 ? 1 : 0;
    d.words.forEach(function (field) {
      field[0].forEach(function (w) {
        var q = kind === 3 ? (stem(w) === stem(token) ? 3 : 0)
          : kind === 2 ? (token.length > 1 && w.indexOf(token) === 0 ? 2 : 0)
          /* Faute de frappe : jamais sur la première lettre (« prix » n'est pas « wix »). */
          : max && w[0] === token[0] && Math.abs(w.length - token.length) <= max && distance(token, w) <= max ? 1 : 0;
        if (q && field[1] > weight) { best = q; weight = field[1]; }
      });
    });
    return { q: best, w: weight };
  }

  var WEIGHT = { 4: 1.3, 3: 1.15, 2: 1, 1: 0.7 }, SURE = { 3: 1, 2: 0.8, 1: 0.5 };

  /* Mots cherchés, leur rareté, et les documents qui en reconnaissent au moins un (les meilleurs d'abord). */
  function search(query) {
    var phrase = norm(query);
    var all = phrase.split(' ').filter(Boolean);
    var tokens = all.filter(function (t) { return !STOP[t]; });
    /* Un seul mot, vide (« make », nom d'un outil ; première lettre tapée) : il est cherché quand même. */
    if (!tokens.length) tokens = all.length === 1 ? all : all.filter(function (t) { return t.length > 3; });
    var ds = build();
    var words = tokens.map(function (t) {
      var kind = 3, found;
      for (; kind; kind--) {
        found = ds.map(function (d) { return match(t, d, kind); });
        if (found.some(function (m) { return m.q; })) break;
      }
      var df = found.filter(function (m) { return m.q; }).length;
      return { found: found, df: df, kind: kind, rare: df ? Math.log(1 + ds.length / df) : 0 };
    });
    /* Mot sur lequel un résultat peut s'appuyer : peu courant, et reconnu sans faute. Une faute ne compte que si tout
       le reste de la phrase est reconnu : sinon « contact » passerait pour « contrat ». */
    var missed = words.some(function (w) { return !w.df; });
    function firm(w) { return !!w.df && w.df <= VAGUE && (w.kind > 1 || !missed); }
    var out = [];
    ds.forEach(function (d, at) {
      var n = 0, score = 0, useful = false;
      words.forEach(function (w) {
        var m = w.found[at];
        if (!m || !m.q) return;
        n++;
        score += w.rare * WEIGHT[m.w] * SURE[m.q];
        if (firm(w)) useful = true;
      });
      if (!n) return;
      var tier = d.fam === phrase ? 4 : d.title === phrase ? 3 : d.phrases.indexOf(phrase) > -1 ? 2 : (' ' + d.title + ' ').indexOf(' ' + phrase + ' ') > -1 ||
        /* Une façon de le dire, d'au moins deux mots, reprise telle quelle dans la phrase. */
        d.phrases.some(function (p) { return p.indexOf(' ') > -1 && (' ' + phrase + ' ').indexOf(' ' + p + ' ') > -1; }) ? 1 : 0;
      out.push({ type: d.type, id: d.id, tier: tier, n: n, score: score, useful: useful, at: at });
    });
    /* À score égal dans une famille nommée en entier, l'ordre du catalogue est gardé. */
    out.sort(function (a, b) {
      if (a.tier === 4 && b.tier === 4) return a.at - b.at;
      return b.tier - a.tier || b.n - a.n || b.score - a.score || a.at - b.at;
    });
    return {
      out: out,
      rare: words.some(firm),
      missed: missed
    };
  }
  function refs(l) { return l.map(function (r) { return { type: r.type, id: r.id }; }); }

  /* → [{ type: 'scenario' | 'goal', id }] du plus proche au moins proche. */
  function find(query) {
    var r = search(query);
    /* Un mot précis dans la phrase : les résultats qui n'ont que des mots vagues sont écartés.
       Que des mots vagues reconnus, et d'autres inconnus : rien de sûr (near propose les plus proches). */
    if (r.rare) return refs(r.out.filter(function (x) { return x.useful || x.tier; }));
    return r.missed ? refs(r.out.filter(function (x) { return x.tier; })) : refs(r.out);
  }
  /* Quand find ne rend rien : jusqu'à trois scénarios qui partagent un mot. */
  function near(query) {
    return refs(search(query).out.filter(function (x) { return x.type === 'scenario'; }).slice(0, 3));
  }

  SA.scenarios = {
    families: families,
    list: list,
    get: function (id) { return Object.prototype.hasOwnProperty.call(byId, id) ? byId[id] : null; },
    find: find,
    near: near
  };
})();
