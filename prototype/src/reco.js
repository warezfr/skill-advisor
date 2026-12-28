/* Skill Advisor prototype: moteur de recommandation sur la base réelle (SA.search).
   Fonction pure : SA.reco.rank(objectif, réponses) renvoie la liste classée, avec la raison de chaque proposition.
   Une réponse « compte » pour un skill si un de ses mots-clés est dans le nom (3 points), dans la description
   de l'auteur (2 points), ou si le skill est dans une catégorie liée à la réponse (2 points).
   Les mots-clés sont comparés mot entier : « ios » ne correspond pas à « axios ».
   Un mot-clé précédé de « = » n'est cherché que dans le nom : il est trop courant pour une description.
   Options qui s'excluent (EXCL) : un skill nommé d'après une autre option que celle choisie passe après tous les autres.
   Avec un scénario (scenarios.js) : un skill retenu pour lui (picks) gagne 5 points et n'est jamais relégué ; un skill
   qui répond à ses mots-clés en gagne 2 ou 3 ; le titre du scénario ouvre alors la liste des raisons.
   Une réponse déterminante du scénario remplacée (DECIDING) : le classement est celui des réponses seules. */
(function () {
  window.SA = window.SA || {};
  var SA = window.SA, T = SA.t;

  var MAP = {
    site: {
      base: ['site-design', 'frontend', 'ux', 'marketing'],
      type: {
        vitrine: { cats: ['site-design'] },
        boutique: { cats: ['ecommerce'], kw: ['shopify', 'ecommerce', 'e-commerce', 'stripe', 'woocommerce', '=checkout'] },
        blog: { kw: ['blog', 'copywriting', '=content', '=writing'] },
        landing: { kw: ['landing', 'conversion', 'cro'] },
        webapp: { cats: ['frontend'] }
      },
      tech: {
        next: { kw: ['next.js', 'nextjs', '=next'] },
        astro: { kw: ['astro'] },
        wordpress: { kw: ['wordpress', 'woocommerce', 'php', '=wp'] },
        html: { kw: ['html', 'css', 'tailwind'] }
      },
      host: {
        vercel: { kw: ['vercel'] },
        cloudflare: { kw: ['cloudflare', 'wrangler', '=workers'] },
        mutu: { kw: ['php', 'wordpress'] }
      },
      needs: {
        design: { cats: ['site-design', 'ux'] },
        seo: { kw: ['seo', 'schema.org', '=schema'] },
        perf: { kw: ['performance', 'vitals', 'lighthouse', '=perf'] },
        a11y: { kw: ['accessibility', 'a11y', 'wcag'] },
        contenu: { kw: ['copywriting', '=content', '=writing', '=copy'] }
      }
    },
    app: {
      base: ['tests', 'methode'],
      type: {
        mobile: { cats: ['mobile'] },
        bureau: { cats: ['desktop-jeu'] },
        web: { cats: ['frontend'] },
        cli: { kw: ['cli', 'terminal', '=shell', '=bash'] },
        api: { cats: ['backend'], kw: ['api', 'graphql'] }
      },
      os: {
        ios: { kw: ['ios', 'swift', 'swiftui', 'xcode', 'apple'] },
        android: { kw: ['android', 'kotlin', 'jetpack'] },
        windows: { kw: ['dotnet', 'winui', 'wpf', 'csharp', '=windows'] },
        macos: { kw: ['swiftui', 'appkit', 'swift', '=macos'] },
        linux: { kw: ['=linux', 'gtk'] },
        multi: { kw: ['cross-platform', 'multiplatform', 'flutter', 'react-native', 'expo', 'electron', 'tauri'] }
      },
      tech: {
        swiftui: { kw: ['swiftui', 'swift'] },
        rn: { kw: ['react-native', 'react native', 'expo'] },
        flutter: { kw: ['flutter', 'dart'] },
        kotlin: { kw: ['kotlin', 'jetpack'] },
        electron: { kw: ['electron'] }
      },
      needs: {
        ui: { cats: ['ux', 'site-design'] },
        tests: { cats: ['tests'], kw: ['tdd', 'e2e', 'playwright', '=test', '=testing', '=tests'] },
        archi: { kw: ['architecture', '=architect', '=patterns'] },
        secu: { cats: ['securite'], kw: ['=security', '=secure', '=auth'] },
        ci: { cats: ['devops'], kw: ['ci', 'deploy', 'deployment', 'release', '=pipeline'] }
      }
    },
    data: {
      base: ['data', 'database', 'documents'],
      source: {
        csv: { kw: ['csv', 'excel', 'xlsx', 'spreadsheet'] },
        sql: { cats: ['database'], kw: ['sql', 'postgres', 'postgresql', 'mysql', 'sqlite'] },
        api: { kw: ['api'] },
        pdf: { kw: ['pdf'] }
      },
      tool: {
        python: { kw: ['python', 'pandas', 'jupyter', 'notebook'] },
        sql: { kw: ['sql', 'postgres', 'postgresql'] },
        r: { kw: ['rstats', 'tidyverse', 'ggplot', '=r'] },
        tableur: { kw: ['xlsx', 'excel', 'spreadsheet', 'sheets'] }
      },
      out: {
        dash: { kw: ['dashboard', 'dashboards'] },
        rapport: { kw: ['docx', 'pptx', 'pdf', '=report', '=reports'] },
        graph: { kw: ['chart', 'charts', 'visualization', 'dataviz', 'd3', '=plot'] },
        modele: { kw: ['machine-learning', 'ml', 'forecast', 'prediction', 'scikit'] }
      },
      needs: {
        clean: { kw: ['cleaning', 'etl', 'data-cleaning'] },
        viz: { kw: ['visualization', 'chart', 'charts', 'dataviz', 'dashboard'] },
        stats: { kw: ['statistics', 'statistical', 'analytics', '=analysis'] },
        auto: { kw: ['automation', 'automate', '=pipeline', '=scheduled'] }
      }
    },
    /* Objectifs par catégorie. Le nom comparé inclut la source (« vercel-labs/agent-skills ») :
       pas de mot-clé « agent », « skills », « ai », « web », « docs », « ui » seul, ils touchent des sources entières. */
    frontend: {
      base: ['frontend', 'ux'],
      fw: {
        react: { kw: ['react'] },
        next: { kw: ['next.js', 'nextjs', '=next'] },
        vue: { kw: ['vue', 'vue.js', 'vuejs', 'nuxt'] }
      },
      host: {
        vercel: { kw: ['vercel-react', 'vercel/next.js', 'deploy-to-vercel'] },
        cloudflare: { kw: ['cloudflare workers', 'nextjs-on-cloudflare', 'wrangler', '=workers'] }
      },
      needs: {
        perf: { kw: ['performance', 'turbopack', '=cache', 'caching'] },
        anim: { kw: ['gsap', 'animation', 'animations', 'view transition'] },
        types: { kw: ['typescript'] },
        auth: { kw: ['clerk', '=auth', 'authentication'] }
      }
    },
    mobile: {
      base: ['mobile', 'ux'],
      os: {
        ios: { kw: ['ios', 'swift', 'swiftui', 'iphone', 'testflight', 'xcode'] },
        android: { kw: ['android', 'kotlin'] },
        multi: { kw: ['react-native', 'expo', 'flutter', 'cross-platform'] }
      },
      tech: {
        swift: { kw: ['swift', 'swiftui', 'uikit'] },
        rn: { kw: ['react-native', 'expo'] },
        flutter: { kw: ['flutter', 'dart'] }
      },
      needs: {
        design: { kw: ['design-mobile-apps', 'ios-design', 'screens', 'layout', 'nativewind'] },
        anim: { kw: ['animation', 'animations', 'animate', '=motion'] },
        tests: { kw: ['=test', 'e2e', 'widgettester', 'testflight'] },
        archi: { kw: ['architecture', '=architect', 'expo modules', '=module'] }
      }
    },
    backend: {
      base: ['backend', 'database'],
      lang: {
        node: { kw: ['node.js', 'nodejs', 'nestjs', 'express', 'fastify'] },
        go: { kw: ['golang', '=go'] },
        rust: { kw: ['rust', 'tokio'] },
        python: { kw: ['python', 'django', 'fastapi', 'flask'] },
        java: { kw: ['java', 'spring boot', 'springboot'] }
      },
      api: {
        rest: { kw: ['rest', 'restful', 'api-design'] },
        graphql: { kw: ['graphql'] }
      },
      needs: {
        archi: { kw: ['architecture', '=patterns', 'api design'] },
        tests: { kw: ['=testing', 'tdd', 'test-driven', 'unit tests', 'integration tests'] },
        secu: { cats: ['securite'], kw: ['=security'] },
        db: { cats: ['database'] }
      }
    },
    database: {
      base: ['database', 'backend'],
      engine: {
        postgres: { kw: ['postgres', 'postgresql', 'supabase', 'neon'] },
        mongo: { kw: ['mongodb', 'mongo'] }
      },
      tool: {
        prisma: { kw: ['prisma'] },
        supabase: { kw: ['supabase'] },
        neon: { kw: ['neon', 'neondatabase'] },
        sql: { kw: ['sql', '=query', 'queries'] }
      },
      needs: {
        schema: { kw: ['table-design', 'schema design', 'data types', '=schema'] },
        perf: { kw: ['sql-optimization', 'query optimization', 'indexing', 'database performance'] },
        migr: { kw: ['database-migration', 'zero-downtime', 'prisma-upgrade', 'mongodb-upgrade', 'schema migrations', 'migration guide'] }
      }
    },
    ia: {
      base: ['ia'],
      type: {
        agent: { kw: ['agents sdk', 'subagent', 'adk', 'agents-cli', 'autonomous', 'create an agent'] },
        mcp: { kw: ['mcp', 'model context protocol'] },
        app: { kw: ['ai sdk', 'llm', 'llms', 'claude api', 'anthropic sdk', 'ai-powered'] },
        rag: { kw: ['rag', 'retrieval', 'vector', 'semantic search'] }
      },
      sdk: {
        claude: { kw: ['claude api', 'anthropic sdk'] },
        aisdk: { kw: ['ai sdk', 'vercel/ai'] },
        adk: { kw: ['adk', 'agents-cli'] },
        cloudflare: { kw: ['agents sdk', 'cloudflare agents'] }
      },
      needs: {
        prompt: { kw: ['prompt', 'prompts'] },
        eval: { kw: ['eval', 'evals', 'evaluation', 'evaluate my agent'] },
        browser: { kw: ['browser', 'navigating', 'scraping'] }
      }
    },
    tests: {
      base: ['tests'],
      type: {
        tdd: { kw: ['tdd', 'test-driven', 'red-green'] },
        review: { kw: ['review', 'code-review'] },
        debug: { kw: ['=debug', 'debugging', 'traceback', 'root cause'] },
        e2e: { kw: ['playwright', 'e2e', 'webapp-testing', 'browser'] }
      },
      code: {
        web: { kw: ['webapp', 'web pages', 'web applications', 'playwright'] },
        go: { kw: ['golang-testing'] },
        rust: { kw: ['rust-testing'] },
        mobile: { kw: ['mobile e2e', 'widgettester'] }
      },
      needs: {
        ab: { kw: ['a/b', 'ab-testing', 'experiment'] },
        secu: { cats: ['securite'], kw: ['=security'] }
      }
    },
    devops: {
      base: ['devops'],
      cloud: {
        azure: { kw: ['azure'] },
        aws: { kw: ['aws', 'lambda', 'eks'] },
        cloudflare: { kw: ['wrangler', 'cloudflare workers', '=workers'] },
        vercel: { kw: ['deploy-to-vercel', 'vercel cli', 'vercel deployment'] }
      },
      tool: {
        docker: { kw: ['docker', 'dockerfile', 'containerized', 'docker compose'] },
        k8s: { kw: ['kubernetes', 'eks', 'k8s'] },
        ci: { kw: ['github actions', 'github-actions', '=ci', 'ci/cd'] },
        serverless: { kw: ['serverless', 'lambda', '=workers', '=functions'] }
      },
      needs: {
        deploy: { kw: ['deploy', 'deployment', 'deployments'] },
        monitor: { kw: ['diagnostics', 'troubleshoot', 'telemetry', 'monitoring', 'log analytics'] },
        secu: { cats: ['securite'], kw: ['=security'] },
        infra: { kw: ['terraform', 'bicep', 'infrastructure as code', 'iac'] }
      }
    },
    securite: {
      base: ['securite'],
      type: {
        audit: { kw: ['security-audit', 'auditor', 'vulnerability', 'vulnerabilities', 'hardening'] },
        auth: { kw: ['auth', 'authentication', 'oauth', 'passkeys', 'sign-in'] },
        threat: { kw: ['threat', 'threats', 'mitigation', 'mitigations'] }
      },
      stack: {
        firebase: { kw: ['firebase'] },
        convex: { kw: ['convex'] },
        betterauth: { kw: ['better-auth'] },
        gcloud: { kw: ['google-cloud'] },
        azure: { kw: ['azure-compliance', 'key vault'] }
      },
      needs: {
        access: { kw: ['rbac', 'authorization', 'iam', 'privilege', 'security rules'] },
        sessions: { kw: ['session management', 'secure sessions', 'sessions', 'secrets'] },
        web: { kw: ['csrf', 'xss', 'injection', 'waf'] }
      }
    },
    marketing: {
      base: ['marketing'],
      goal: {
        seo: { kw: ['seo'] },
        content: { kw: ['copywriting', 'content-strategy', '=copy', '=content'] },
        email: { kw: ['email', 'cold-email', 'outbound'] },
        brand: { kw: ['brand', 'branding'] }
      },
      channel: {
        web: { kw: ['seo', 'search engine', '=schema'] },
        ai: { kw: ['ai-seo', 'geo', 'chatgpt', 'perplexity'] },
        mail: { kw: ['email', 'inbox', 'deliverability', 'subscribers'] }
      },
      needs: {
        ideas: { kw: ['marketing-ideas', 'growth', 'psychology'] },
        audit: { kw: ['seo-audit', 'diagnose'] },
        scale: { kw: ['programmatic', 'at scale'] },
        edit: { kw: ['copy-editing', 'proofread', 'tighten'] }
      }
    },
    documents: {
      base: ['documents', 'data'],
      format: {
        docx: { kw: ['docx', 'word'] },
        pptx: { kw: ['pptx', 'slides', 'presentation', 'presentations', 'powerpoint'] },
        xlsx: { kw: ['xlsx', 'excel', 'spreadsheet'] },
        pdf: { kw: ['pdf'] }
      },
      act: {
        create: { kw: ['=create', 'from scratch', 'create, read', 'create and edit', 'create strategic'] },
        read: { kw: ['extracting', 'extract text', 'reading', 'ocr', 'view-pdf'] },
        convert: { kw: ['convert', 'converting', 'convert-documents'] }
      },
      needs: {
        gws: { kw: ['gws', 'google slides', 'google workspace'] },
        html: { kw: ['html presentations', 'html-slides'] },
        ocr: { kw: ['ocr', 'redact'] }
      }
    },
    ux: {
      base: ['ux', 'site-design'],
      type: {
        system: { kw: ['design-system', 'design tokens'] },
        anim: { kw: ['animation', 'animations', 'animate', 'motion'] },
        a11y: { kw: ['accessibility', 'a11y', 'aria', 'wcag'] },
        type: { kw: ['typography', 'type scale', '=font', '=fonts'] }
      },
      tech: {
        css: { kw: ['css', 'tailwind'] },
        react: { kw: ['react'] },
        rn: { kw: ['react-native', 'expo'] },
        three: { kw: ['three.js', 'threejs', 'webgl'] }
      },
      needs: {
        review: { kw: ['reviews', '=improve', 'review-animations'] },
        perf: { kw: ['animation-performance', 'frame budget', 'main thread', '=perf'] },
        tokens: { kw: ['design tokens', 'token architecture', 'token files'] }
      }
    },
    ecommerce: {
      base: ['ecommerce'],
      platform: {
        shopify: { kw: ['shopify'] },
        stripe: { kw: ['stripe'] },
        wordpress: { kw: ['wordpress', 'woocommerce', '=wp'] }
      },
      pay: {
        card: { kw: ['card', 'cards', 'checkout', 'payment', 'payments'] },
        sub: { kw: ['checkout, subscriptions', 'recurring'] },
        agent: { kw: ['x402', 'agent payments', 'agent-payment', 'a2a-pay'] }
      },
      needs: {
        shop: { kw: ['storefront', 'cart', '=admin', 'customer'] },
        intl: { kw: ['cross-border', 'international', 'markets'] }
      }
    },
    methode: {
      base: ['methode', 'tests'],
      type: {
        plan: { kw: ['writing-plans', 'executing-plans', '=plan', 'spec', 'implementation plan', 'sharpen a plan'] },
        git: { kw: ['git', 'commit', 'commits', 'worktrees'] },
        docs: { kw: ['adr', 'grill-with-docs', 'documentation', 'markdown file'] },
        handoff: { kw: ['handoff', 'hand off', 'summary'] }
      },
      needs: {
        skills: { kw: ['find-skills', 'writing-skills', 'discover and install'] },
        archi: { kw: ['architecture', '=architect'] },
        research: { kw: ['research', 'investigate', 'primary sources'] },
        meeting: { kw: ['meeting', 'standup'] }
      }
    },
    'desktop-jeu': {
      base: ['desktop-jeu'],
      engine: {
        three: { kw: ['three.js', 'threejs', 'webgl', '=three'] },
        godot: { kw: ['godot', 'gdscript'] },
        unity: { kw: ['unity'] },
        web: { kw: ['html5', 'canvas', 'browser games', 'browser game'] }
      },
      type: {
        scene: { kw: ['scene', 'scenes', 'geometry', 'materials', 'camera'] },
        game: { kw: ['game', 'games', 'playable', 'gamedev'] },
        anim: { kw: ['threejs-animation', 'godot-animation', 'animationplayer', 'skeletal', 'keyframe', 'tween'] }
      },
      needs: {
        ui: { kw: ['hud', 'huds', 'menus', 'game-ui'] },
        feel: { kw: ['game-feel', 'juice', 'screen shake', 'hit-stop'] },
        fx: { kw: ['shaders', 'shader', 'postprocessing', 'post-processing', 'effects'] },
        assets: { kw: ['sprites', 'textures', '3d assets'] }
      }
    }
  };

  /* Questions à choix unique dont les options s'excluent : goal → { question: { opts: [options rivales], ok: { option: [options compatibles] } } }.
     Une option absente de opts (« Je ne sais pas », « Plusieurs », « HTML simple ») n'écarte rien. */
  var EXCL = {
    site: { tech: { opts: ['next', 'astro', 'wordpress'] } },
    app: {
      os: { opts: ['ios', 'android', 'windows', 'macos', 'linux'], ok: { ios: ['macos'], macos: ['ios'] } },
      tech: { opts: ['swiftui', 'rn', 'flutter', 'kotlin', 'electron'] }
    },
    data: { tool: { opts: ['python', 'r'] } },
    frontend: { fw: { opts: ['react', 'next', 'vue'], ok: { next: ['react'] } } },
    mobile: { os: { opts: ['ios', 'android'] }, tech: { opts: ['swift', 'rn', 'flutter'] } },
    backend: { lang: { opts: ['node', 'go', 'rust', 'python', 'java'] } },
    database: { engine: { opts: ['postgres', 'mongo'] } },
    ia: { sdk: { opts: ['claude', 'aisdk', 'adk', 'cloudflare'] } },
    tests: { code: { opts: ['go', 'rust'] } },
    devops: { cloud: { opts: ['azure', 'aws', 'cloudflare', 'vercel'] } },
    securite: { stack: { opts: ['firebase', 'convex', 'betterauth', 'gcloud', 'azure'] } },
    documents: { format: { opts: ['docx', 'pptx', 'xlsx', 'pdf'] } },
    ux: { tech: { opts: ['react', 'rn', 'three'] } },
    ecommerce: { platform: { opts: ['shopify', 'stripe', 'wordpress'] } },
    'desktop-jeu': { engine: { opts: ['three', 'godot', 'unity', 'web'], ok: { three: ['web'], web: ['three'] } } }
  };

  /* Technologies qu'un nom de skill annonce : [libellé, mots-clés du nom, autres mots qui la citent dans un projet]. Un skill nommé d'après l'une d'elles n'est « pour ce projet »
     que si le projet la cite : voir projectText. */
  var TECH = [
    ['Flutter', ['flutter']], ['Expo ou React Native', ['expo', 'react-native', 'eas']], ['Swift ou iOS', ['swift', 'swiftui', 'ios']],
    ['Android', ['android'], ['kotlin']], ['Wear OS', ['wear-compose', 'wear-os']], ['Kotlin', ['kotlin']], ['Django', ['django']], ['Laravel', ['laravel']], ['Ruby on Rails', ['rails', 'ruby']],
    ['Spring Boot', ['springboot', 'spring-boot']], ['Java', ['java']], ['NestJS', ['nestjs']], ['Next.js', ['nextjs', 'next']], ['Vue', ['vue', 'nuxt', 'nuxt4']],
    ['Angular', ['angular']], ['Svelte', ['svelte']], ['Astro', ['astro']], ['Prisma', ['prisma']], ['Supabase', ['supabase']], ['Neon', ['neon']],
    ['MongoDB', ['mongodb']], ['Redis', ['redis']], ['Firebase', ['firebase']], ['Convex', ['convex']], ['Clerk', ['clerk'], ['connexion']], ['Better Auth', ['better-auth'], ['connexion']],
    ['Stripe', ['stripe'], ['carte bancaire']], ['Shopify', ['shopify']], ['WordPress', ['wordpress', 'wp', 'woocommerce']], ['Webflow', ['webflow-cli', 'webflow']],
    ['Figma', ['figma']], ['Azure', ['azure']], ['AWS', ['aws']], ['Google Workspace', ['gws', 'google-slides']], ['Google ADK', ['google-agents-cli', 'adk']],
    ['Cloudflare', ['cloudflare', 'wrangler', 'workers']], ['Vercel', ['vercel-cli', 'deploy-to-vercel'], ['vercel']], ['Terraform', ['terraform']], ['Kubernetes', ['kubernetes', 'helm']], ['Docker', ['docker']],
    ['Playwright', ['playwright']], ['GSAP', ['gsap'], ['animation', 'animations']], ['Three.js', ['threejs', 'three.js']], ['Remotion', ['remotion']], ['Unity', ['unity']], ['Godot', ['godot']],
    ['Solidity', ['solidity', 'web3']], ['Go', ['golang']], ['Rust', ['rust']], ['Python', ['python', 'fastapi']], ['.NET', ['dotnet', 'aspnetcore', 'csharp', 'winui']],
    ['PHP', ['php']], ['dbt', ['dbt']], ['Airflow', ['airflow']], ['Firecrawl', ['firecrawl']], ['LinkedIn', ['linkedin']], ['Lark', ['lark']], ['Qt', ['qt', 'qt-qml']],
    ['Electron', ['electron']], ['Tauri', ['tauri']], ['VS Code', ['vscode']], ['Sentry', ['sentry']]
  ];

  /* Ce que l'application sait installer (contrat, règles 3 et 4) : le reste s'installe à la main. */
  var NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
  var SRC_RE = /^[\w.-]+\/[\w.-]+$/;
  function sourceOk(src) {
    src = String(src || '');
    if (SRC_RE.test(src)) return !src.split('/').some(function (s) { return s.charAt(0) === '.'; });
    return src.length <= 2000 && /^https:\/\/[^\/\s?#@:]+/i.test(src);
  }

  var NOCAT = ['', '', '', 0, []];
  function db() { return SA.search || { items: [], cats: [], details: {} }; }

  var reCache = {};
  function re(kw) {
    if (!reCache[kw]) {
      var body = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[-\s]/g, '[-\\s]?');
      reCache[kw] = new RegExp('(^|[^a-z0-9])' + body + '($|[^a-z0-9])');
    }
    return reCache[kw];
  }

  var idx = null, catIx = null, builtFor = null;
  function build() {
    /* La base peut être remplacée par la version en ligne : l'index suit. */
    if (idx && builtFor === db()) return;
    builtFor = db();
    idx = {}; catIx = {};
    var d = db();
    d.cats.forEach(function (c, i) { catIx[c.id] = i; });
    d.items.forEach(function (it) { idx[it[0]] = it; });
  }

  /* Points d'une réponse pour un skill : 3 nom, 2 description ou catégorie, 0 sinon. */
  function points(rule, it, name, desc) {
    var best = 0, i;
    var kw = rule.kw || [];
    for (i = 0; i < kw.length && best < 3; i++) {
      var only = kw[i].charAt(0) === '=', k = only ? kw[i].slice(1) : kw[i];
      if (re(k).test(name)) best = 3;
      else if (!only && best < 2 && desc && re(k).test(desc)) best = 2;
    }
    if (best < 2) {
      var cats = rule.cats || [];
      for (i = 0; i < cats.length; i++) if (it[4].indexOf(catIx[cats[i]]) > -1) { best = 2; break; }
    }
    return best;
  }

  /* from : SA.data.fr pour le texte lu par le classement, sinon les libellés affichés. */
  function optLabel(goal, qid, v, from) {
    var g = (from || SA.data && SA.data.goals || {})[goal], out = String(v);
    ((g && g.qs) || []).forEach(function (q) {
      if (q.id !== qid) return;
      q.opts.forEach(function (o) { if (o[0] === v) out = o[1]; });
    });
    return out;
  }

  function bare(k) { return k.charAt(0) === '=' ? k.slice(1) : k; }
  /* Mots-clés d'une règle trouvés dans le nom seul du skill (sans la source : « vercel-labs » ne dit rien du sujet). */
  function nameHits(rule, nm) {
    return (rule.kw || []).map(bare).filter(function (k) { return re(k).test(nm); });
  }

  /* Réponses du scénario remplacées par une autre valeur. « nsp » dans le scénario : toute réponse le précise.
     Les besoins (choix multiples) ne sont pas regardés. */
  function replaced(scen, answers) {
    var was = (scen && scen.ans) || {};
    return Object.keys(was).filter(function (k) {
      var now = (answers || {})[k];
      return typeof was[k] === 'string' && was[k] !== 'nsp' && now != null && now !== '' && now !== was[k];
    });
  }
  /* Questions qui décident du projet : une réponse remplacée là, et le scénario ne pèse plus sur le classement. */
  var DECIDING = ['os', 'tech', 'fw', 'lang', 'engine', 'platform', 'cloud', 'tool', 'format'];
  function dropped(scen, answers) {
    return replaced(scen, answers).some(function (k) { return DECIDING.indexOf(k) > -1; });
  }

  /* Options rivales qui nomment le skill : libellés des options, vide si le skill répond à la réponse choisie.
     Un mot-clé déjà porté par une autre réponse choisie (SQL en source et en outil) n'écarte rien. */
  function offOf(goal, m, answers, it) {
    var ex = EXCL[goal], out = [];
    if (!ex) return out;
    var nm = String(it[1]).toLowerCase();
    var chosenKw = Object.create(null);
    Object.keys(m).forEach(function (qid) {
      if (qid === 'base') return;
      var a = answers[qid];
      (Array.isArray(a) ? a : a == null ? [] : [a]).forEach(function (v) {
        ((m[qid][v] || {}).kw || []).forEach(function (k) { chosenKw[bare(k)] = qid; });
      });
    });
    Object.keys(ex).forEach(function (qid) {
      var v = answers[qid], q = ex[qid];
      if (typeof v !== 'string' || q.opts.indexOf(v) < 0 || !m[qid] || !m[qid][v]) return;
      /* Le nom répond à la réponse choisie : le skill reste à sa place, même s'il cite aussi une autre option. */
      if (nameHits(m[qid][v], nm).length) return;
      var ok = (q.ok || {})[v] || [];
      q.opts.forEach(function (w) {
        if (w === v || ok.indexOf(w) > -1 || !m[qid][w]) return;
        var hits = nameHits(m[qid][w], nm).filter(function (k) { return !(k in chosenKw); });
        if (hits.length) out.push(optLabel(goal, qid, w));
      });
    });
    return out;
  }

  /* Mots du projet : scénario (titre, phrase, mots-clés, façons de le dire) et réponses choisies. Sans scénario, « Je ne sais pas »
     ouvre toutes les options de la question ; avec un scénario, c'est lui qui dit le projet. « Plusieurs » plateformes ne cite pas
     toutes les technologies : la question suivante ou le scénario le précise. */
  function projectText(goal, m, answers, scen) {
    var out = scen ? (scen.fr || [scen.t, scen.hint]).concat(scen.kw || [], scen.syn || []) : [];
    Object.keys(m).forEach(function (qid) {
      if (qid === 'base') return;
      [].concat(answers[qid] == null ? [] : answers[qid]).forEach(function (v) {
        (v === 'nsp' ? (scen ? [] : Object.keys(m[qid])) : [v]).forEach(function (o) {
          if (!m[qid][o] || (o === 'multi' && (scen || (answers.tech && answers.tech !== 'nsp')))) return;
          out.push(optLabel(goal, qid, o, SA.data.fr));
          out = out.concat((m[qid][o].kw || []).map(bare));
        });
      });
    });
    return out.join(' | ').toLowerCase();
  }
  /* Première technologie annoncée par le nom du skill que le projet ne cite pas, sinon ''. */
  function foreignTech(nm, text) {
    for (var i = 0; i < TECH.length; i++) {
      var hit = TECH[i][1].some(function (k) { return re(k).test(nm); });
      if (hit && !TECH[i][1].concat(TECH[i][2] || []).some(function (k) { return re(k).test(text); })) return TECH[i][0];
    }
    return '';
  }

  /* Raison en une phrase quand l'application ne sait pas installer cette entrée, sinon ''. */
  function manual(id) {
    build();
    var it = idx[id];
    if (!it) return '';
    if (!sourceOk(it[2])) return T('Sa source n’est pas un dépôt GitHub : installez-le depuis sa page skills.sh.');
    if (!NAME_RE.test(String(it[1]))) return T('Son nom contient des caractères refusés : installez-le depuis sa page skills.sh.');
    return '';
  }

  SA.reco = {
    map: MAP,
    /* goal → questions dont les options s'excluent */
    excl: Object.keys(EXCL).reduce(function (o, g) { o[g] = Object.keys(EXCL[g]); return o; }, {}),
    manual: manual,
    /* Vrai quand le scénario choisi ne compte plus : ses réponses déterminantes ont été changées. */
    dropped: dropped,
    item: function (id) { build(); return idx[id] || null; },
    /* Skill trouvé hors de skills.sh, sans note : { d, st, p, l, v, from }, sinon null. v est null tant que rien n'a été contrôlé. */
    more: function (id) {
      var m = (db().more || {})[id];
      return m ? { d: m[0], st: m[1], p: m[2], l: m[3], v: m[4], from: m[5] } : null;
    },
    /* Résultats d'un annuaire ajoutés à la base en mémoire, pour les lire et les choisir comme les autres. Rend leurs identifiants. */
    extend: function (rows) {
      build();
      var d = db(), low = {}, items = d.items.slice(), more = {}, k;
      for (k in d.more || {}) more[k] = d.more[k];
      items.forEach(function (it) { low[it[0].toLowerCase()] = it[0]; });
      var ids = (rows || []).map(function (r) {
        var id = r.source + '/' + r.name, was = low[id.toLowerCase()];
        if (was) return was;
        low[id.toLowerCase()] = id;
        items.push([id, r.name, r.source, 0, [], 0, null, null, 0]);
        more[id] = [r.about || '', r.stars == null ? null : r.stars, null, r.license || null, null, r.from];
        return id;
      });
      var next = {};
      for (k in d) next[k] = d[k];
      next.items = items; next.more = more;
      SA.search = next;
      return ids;
    },

    /* Serveurs MCP conseillés : catalogue MCP (SA.mcpCatalog, ou le catalogue complet passé en list), classés par
       catégories de l'objectif et des réponses, puis par mots-clés des réponses, puis par note. → [{ e, rel, why }] */
    mcp: function (goal, answers, list, scen) {
      var m = MAP[goal];
      if (!m) return [];
      list = list || ((SA.mcpCatalog || {}).servers || []);
      if (dropped(scen, answers)) scen = null;
      answers = answers || {};
      var cats = {}, kws = [], why = {};
      (m.base || []).forEach(function (c) { cats[c] = cats[c] || 1; });
      Object.keys(m).forEach(function (qid) {
        if (qid === 'base') return;
        var a = answers[qid];
        if (a == null || a === '') return;
        (Array.isArray(a) ? a : [a]).forEach(function (v) {
          var rule = m[qid][v];
          if (!rule) return;
          (rule.cats || []).forEach(function (c) { cats[c] = 2; why[c] = optLabel(goal, qid, v); });
          (rule.kw || []).forEach(function (k) { k = String(k).replace(/^=/, '').toLowerCase(); if (k.length > 2) { kws.push(k); why['kw:' + k] = optLabel(goal, qid, v); } });
        });
      });
      var out = [];
      list.forEach(function (e) {
        var rel = 0, w = [];
        (e.cats || []).forEach(function (c) { if (cats[c]) { rel += cats[c]; if (why[c] && w.indexOf(why[c]) < 0) w.push(why[c]); } });
        var text = (String(e.id).split('/').pop() + ' ' + (e.title || '') + ' ' + (e.description || '')).toLowerCase();
        kws.forEach(function (k) { if (text.indexOf(k) > -1) { rel += 3; if (w.indexOf(why['kw:' + k]) < 0) w.push(why['kw:' + k]); } });
        /* Mots-clés du scénario : mots entiers, comme pour les skills (« event » n’est pas dans « prevent »). */
        if (scen && points({ kw: scen.kw }, null, (String(e.id).split('/').pop() + ' ' + (e.title || '')).toLowerCase(), String(e.description || '').toLowerCase())) {
          rel += 3;
          if (w.indexOf(scen.t) < 0) w.unshift(scen.t);
        }
        if (!rel || e.verdict === 'rouge') return;
        out.push({ e: e, rel: rel, why: w });
      });
      out.sort(function (a, b) { return (b.rel * 10 + ((b.e.score || {}).total || 0)) - (a.rel * 10 + ((a.e.score || {}).total || 0)); });
      return out;
    },

    /* Plugins conseillés : même règle que les serveurs MCP, sur le catalogue des plugins (champ plugins). */
    plugins: function (goal, answers, list, scen) {
      return SA.reco.mcp(goal, answers, list || ((SA.pluginCatalog || {}).plugins || []), scen);
    },

    /* → [{ id, it, rel, why: [libellés des réponses reconnues], base: libellé de catégorie ou '', off: [libellés d'options rivales], weak }]
       weak : '' quand le skill est pour ce projet ; sinon, en une phrase, pourquoi il n'est qu'une autre piste. Ces pistes viennent après. */
    rank: function (goal, answers, scen) {
      build();
      var m = MAP[goal];
      if (!m) return [];
      var d = db(), out = [];
      answers = answers || {};
      if (dropped(scen, answers)) scen = null;
      var baseIx = m.base.map(function (c) { return catIx[c]; });
      var picks = Object.create(null);
      ((scen && scen.picks) || []).forEach(function (id) { picks[id] = true; });
      /* Autre réponse du scénario remplacée : un pick qui la contredit redevient un skill comme un autre. */
      var changed = replaced(scen, answers).length > 0;
      var words = projectText(goal, m, answers, scen);
      /* Libellé qui ne redit pas le nom du scénario (« Un serveur MCP » pour « Serveur MCP »). */
      function notScen(w) { return w.toLowerCase().indexOf(scen.t.toLowerCase()) < 0; }
      /* Réponse à la première question de l'objectif, celle qui dit le projet : elle vaut le sujet du scénario. */
      var q1 = Object.keys(m)[1], mainRule = answers[q1] !== 'multi' ? m[q1][answers[q1]] : null;
      d.items.forEach(function (it) {
        var k = d.details[it[0]];
        /* Le conseil ne propose que des skills notés ET contrôlés (fiche complète) : note, description, contrôle, audits.
           Les autres restent visibles dans la Recherche. */
        if (it[6] == null || !k) return;
        var name = (it[1] + ' ' + it[2]).toLowerCase();
        var desc = k && k.d ? k.d.toLowerCase() : '';
        var rel = 0, why = [], base = '', onTopic = false;
        Object.keys(m).forEach(function (qid) {
          if (qid === 'base') return;
          var a = answers[qid];
          if (a == null || a === '') return;
          (Array.isArray(a) ? a : [a]).forEach(function (v) {
            var rule = m[qid][v];
            if (!rule) return;
            var p = points(rule, it, name, desc);
            if (p) { rel += p; why.push(optLabel(goal, qid, v)); }
          });
        });
        for (var i = 0; i < baseIx.length; i++) {
          if (it[4].indexOf(baseIx[i]) > -1) { rel += 1; base = T(d.cats[baseIx[i]].label); break; }
        }
        var nmd = String(it[1]).toLowerCase();
        var pick = !!picks[it[0]], off = pick && !changed ? [] : offOf(goal, m, answers, it);
        if (scen && !(pick && off.length)) {
          /* Le sujet se lit dans le nom ou la description, pas dans le nom du dépôt (« googleworkspace/cli »). */
          var p = pick ? 5 : points({ kw: scen.kw }, NOCAT, nmd, desc);
          if (p) { rel += p; onTopic = true; why = [scen.t].concat(why.filter(notScen)); }
        }
        if (!rel) return;
        var weak = '';
        if (off.length) weak = T('Concerne plutôt : {0}.', off.join(', '));
        else if (!pick || changed) {
          var other = foreignTech(nmd, words);
          var onMain = mainRule && points({ kw: mainRule.kw }, NOCAT, nmd, '');
          if (!why.length) weak = T('Bien noté dans sa catégorie, sans lien direct avec vos réponses.');
          else if (other) weak = T('Concerne {0}, que votre projet ne cite pas.', T(other));
          else if (scen && !onTopic && !onMain) {
            /* La réponse qui porte le nom du scénario ne compte pas ici : « Landing page, mais pas Landing page » ne dit rien. */
            var others = why.filter(notScen);
            weak = others.length ? T('Répond à « {0} », mais pas au sujet « {1} ».', others.join(T(' », « ')), scen.t) : T('Cite « {0} », mais ce n’est pas son sujet.', scen.t);
          }
        }
        out.push({ id: it[0], it: it, rel: rel, why: why, base: base, off: off, weak: weak });
      });
      /* Les autres pistes passent après, et les skills d'une autre option tout à la fin.
         Ensuite, une réponse reconnue de plus pèse environ 30 points de note. */
      function order(a, b) {
        return (a.off.length ? 1 : 0) - (b.off.length ? 1 : 0) || (a.weak ? 1 : 0) - (b.weak ? 1 : 0) ||
          (b.rel * 12 + b.it[6]) - (a.rel * 12 + a.it[6]) || b.it[3] - a.it[3];
      }
      /* Aucune réponse précise (« Je ne sais pas » partout) : les mieux notés de la catégorie sont le conseil, pas une autre piste. */
      if (!out.some(function (r) { return !r.weak; })) out.forEach(function (r) { if (!r.why.length && !r.off.length) r.weak = ''; });
      out.sort(order);
      /* Même nom, autre dépôt : seul le premier reste, les copies deviennent d'autres pistes. */
      var first = Object.create(null);
      out.forEach(function (r) {
        var nm = String(r.it[1]).toLowerCase().replace(/[^a-z0-9]+/g, '-');
        if (r.weak) return;
        if (first[nm]) r.weak = T('Même nom que celui de {0}, déjà proposé plus haut.', first[nm]);
        else first[nm] = r.it[2];
      });
      return out.sort(order);
    }
  };
})();
