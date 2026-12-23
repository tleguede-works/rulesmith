# Audit rulesmith : failles de génération des règles et standards seniors

Mis à jour le 2026-12-23 sur la branche `feat/cli-design-domain` (205 tests). Audit initial du 2026-12-17 sur la 0.2.0 (commit `265452e`).

## Comment lire ce document

Chaque constat de l'audit initial a été **rejoué sur le code actuel** par un vérificateur indépendant, dans des projets jetables, sans lire le changelog. Les statuts ci-dessous sont ce qu'il a observé, pas ce que les commits annoncent.

| Statut | Sens |
|---|---|
| CORRIGÉ | le contournement ne marche plus |
| PARTIEL | une partie est fermée, le reste marche encore (précisé) |
| LIMITE DOCUMENTÉE | non corrigeable par du code seul ; le README le dit |
| OUVERT | marche encore |

Le document sert aussi de grille pour auditer d'autres projets : chaque ligne donne la commande qui prouve l'état.

## Résumé

L'audit initial concluait qu'un agent pressé pouvait produire un jeu de règles vide, le faire passer pour approuvé et le faire valider par la CI. **Ce chemin est fermé pour les fichiers vides, les domaines « covered » sans fichier, la CI sur une base absente ou un clone superficiel, et le diff masqué.** Il reste ouvert par deux portes (l'omission en masse, la troisième, est fermée le 2026-12-21, voir N1) :

1. **La décision humaine** reste un fichier (`rules.lock`, `rules-waiver.json`, `confirmed: true`) qu'un agent qui a un terminal peut écrire. Seule la signature (`verify --signers`) la lie au propriétaire.
2. **Le guard local** est une aide : il laisse passer de nombreuses formes de `git commit --no-verify`. La CI est la seule barrière qui compte.

| Périmètre | Constats | Corrigés | Partiels | Limite documentée | Ouverts |
|---|---|---|---|---|---|
| Cas OpenCode (cause racine) | 3 | 3 | 0 | 0 | 0 |
| Génération des règles (G1 à G13) | 13 | 8 | 3 | 2 | 0 |
| Gate de commit et CI (C1 à C15) | 15 | 8 | 4 | 1 | 2 |
| Procédure du skill | 5 | 4 | 1 | 0 | 0 |
| Nouveaux constats (N1 à N9) | 9 | 5 | 0 | 3 | 1 |
| SKILL.md contre le skill d'origine | 10 | 10 | 0 | 0 | 0 |

## Historique des corrections (33 commits, 205 tests)

| Commit | Ce qu'il corrige |
|---|---|
| fix: let the agent draft rule files | Cas OpenCode : le guard laisse l'agent écrire `.rulesmith/rules/` ; `domain --status covered` refuse un fichier absent ou vide ; `status` sépare le travail de l'agent (exit 1) de celui du propriétaire (exit 4). |
| fix: close CI, diff, guard and audit bypasses | `verify` échoue sur une base introuvable et contrôle les merges ; le diff est lu en mode neutre ; le guard Claude Code juge Write, Edit, NotebookEdit ; `hook uninstall` exige un humain ; `baseline` n'écrase plus ; l'audit refuse `{{…}}`, GENERATOR NOTES et `adapted from`. |
| docs(skill): the template is the source | SKILL.md réécrit : copier, supprimer les notes, remplir, ne jamais réordonner. Reference map rétablie, renvois résolus, plafond à 500 lignes. |
| feat(audit): template-coverage | Un fichier copié d'un template garde chacune de ses sections, sauf omission déclarée avec sa raison. |
| feat(rules): error-codes | Domaine repris de forge-rules et aligné sur RFC 9457 ; `approve` affiche chaque section omise. |
| feat(verify): a signed approval | `verify --signers` exige un commit signé par une clé listée sur la base ; corrige un identifiant d'arbre vide faux depuis la 0.1.0. |
| fix(templates): correct facts | Les erreurs factuelles des overlays corrigées sur les docs officielles ; une gate dont le glob ne touche rien est refusée. |
| feat(templates): core, domain, overlay waves | Les templates citent leurs normes (ASVS 5.0, WCAG 2.2, RFC 9457, Core Web Vitals, CycloneDX, SLSA, DTCG, CLDR…) et les frameworks à leur version courante (Next 16, Angular 22, NestJS 12, Spring Boot 4, Expo 58, TS 6/7). |
| fix(opencode): init installs the tool files | `init` écrit l'agent, le plugin et la commande ; `doctor` échoue si l'agent de l'outil configuré manque ; `rulesmith setup` installe le skill globalement. |
| test(templates) | Une copie fidèle de chaque template passe l'audit (un seul projet qui porte tous les templates). |
| feat(rules): api-design, observability, database-migrations | Trois domaines manquants de l'audit initial. |
| feat(verify): a review in CI | `verify --review "<commande>"` refait la revue en CI ; un seul verdict JSON accepté ; les réponses relayées par un agent sont marquées et listées à l'approbation. |
| fix: defects found by the end-to-end test | Un seul verdict par revue CI, cause d'erreur lisible, avertissements d'`init` (JSONC, `.bak`), `setup --check` sur les fichiers en trop, renvois lus dans le code inline et entre sections ; vingt renvois cassés dans les templates corrigés. |
| feat(skill): read the generator notes first | SKILL lit les GENERATOR NOTES d'abord ; une ligne `notes:` par template dans le rapport ; `template-coverage` la vérifie. |
| feat(rules): four domains | messaging-and-jobs, delivery-and-infrastructure, personal-data (RGPD), ai-features (OWASP LLM Top 10 2025). |
| docs: README for a public release | README réécrit ; publication npm public préparée. |
| feat(init): the skill next to the project | `init` copie le skill dans le projet (ignoré par Git) ; le skill lit `.rulesmith/local/cli`. |
| fix: second end-to-end test | Octet BOM sur stdin (PowerShell 5.1) rendait le guard aveugle ; `--json` indique fichier et ligne ; alias `claude`. |
| fix(audit): bulk omission is bounded | N1, G1 : raison propre à chaque omission, plafond de la moitié du template, exception approuvée par le propriétaire. |
| feat(audit): a technology overlay the stack calls for is required | G5 : signal de stack, ligne `overlay:` dans le rapport, titre de l'overlay dans une règle. |
| feat(audit): source tags are read | G6 : la ligne citée par `[deduced]` porte du code et un mot de la règle ; `[imposed: common sense]` refusé. |
| feat(guard): read more shell forms and PowerShell | C10, C11, N3 : accolades, casse, `--config-env`, `GIT_CONFIG_*`, `find -exec`, `node -e`, cmdlets PowerShell. |
| feat(ci): sync writes the verify workflow | C14 : workflow généré, `doctor` le vérifie, le guard le protège. |
| fix(waiver): one story | G13, N2 : `waive`, `status`, `check`, `verify`, `doctor` disent la même chose. |
| feat(status): the guest profile | G12 : `status` et `init` disent que les règles restent locales. |
| docs: refresh the audit at 09fdbec | Statuts, historique et comptes remis à jour. |
| feat(rules): documentation domain, Python, Go and Rust overlays | Le dernier domaine senior de l'audit initial et les trois overlays manquants ; signaux de détection et overlay exigé. |
| fix(gates): the remaining partial findings | G7, G10, C7, C13, C15 : sections et gates plus stricts, raison de domaine, signaux de base de données, profil dans le hash, hook pre-push. |
| feat(gates): fix lines, suppressions, one-way doors | Chaque gate dit à l'agent quoi corriger (`fix:`, exigé par l'audit) ; gate `no-bare-suppression` ; le guard refuse les actions irréversibles (liste du kit, ajouts du projet, désactivation motivée et approuvée) ; `audit` et `approve` montrent la part des interdits tenue par une gate. |
| feat(rules): .NET, Kotlin, Vue, Svelte and Express overlays | Les cinq overlays restants, leurs signaux et exclusions (`unless`), `.csproj` et catalogue Gradle lus comme manifestes, solution .NET détectée par `map`. |

## Cas OpenCode : des domaines « covered » sans aucun fichier de règles

| # | Défaut | Statut | Preuve au HEAD |
|---|---|---|---|
| 1 | Le guard OpenCode interdisait d'écrire `.rulesmith/rules/` | CORRIGÉ | événement `write .rulesmith/rules/security.md` : `allow` ; `rules.lock` : `block state-write` |
| 2 | `domain X --status covered` sans vérifier le fichier | CORRIGÉ | fichier absent : `E-DOMAIN-NO-FILE`, exit 1 ; vide : `E-DOMAIN-EMPTY-FILE`, exit 1 |
| 3 | `status` sort en 4 et renvoie vers `questions` en boucle | CORRIGÉ | exit 1 tant que l'agent a du travail ; `next` dit de continuer pendant que le propriétaire décide |

Bug connexe corrigé le 2026-12-18 : en init OpenCode seul, `doctor` ne se plaignait de l'agent relecteur que si `.claude` n'existait pas. `init` écrit maintenant les fichiers de l'outil et `doctor` échoue si l'agent de l'outil configuré manque.

## Génération des règles

| ID | Statut | Constat | Ce qu'il en reste |
|---|---|---|---|
| G1 | CORRIGÉ | Fichiers de 0 octet acceptés | 0 octet, titre seul, section vide échouent (`template-coverage`) ; l'omission en masse est bornée (N1). Reste : l'audit ne juge pas le contenu d'une section remplie. |
| G2 | LIMITE DOCUMENTÉE | Faux TTY (`node --import`) passe `approve`, `init --confirm`, `waive`, `baseline --update` | Reproduit sous Windows ; README « Limits ». Seul `verify --signers` lie l'approbation au propriétaire. |
| G3 | LIMITE DOCUMENTÉE | `rules.lock`, `confirmed`, décisions, waiver s'écrivent à la main | README « Limits » (ajouté le 2026-12-21). Le guard Claude Code refuse ces écritures ; `--signers` est la barrière. |
| G4 | PARTIEL | `answer --by Owner` sans humain | Chaque réponse est marquée « relayed by an agent », listée à `approve`, et `via` figure dans `D-NNN.md`. `answers: human` (config) exige un terminal mais reste opt-in. L'agent peut encore se répondre à lui-même. |
| G5 | CORRIGÉ | Les overlays techno ne sont jamais exigés | Corrigé le 2026-12-21. `src/facts/overlay-signals.yaml` lie chaque overlay à ses signaux (dépendance, fichier). Quand le projet porte le signal, `template-coverage` exige dans le rapport `overlay: <nom> — <où>` plus un titre de l'overlay dans un fichier de règles, ou `no overlay: <nom> — <raison>`. Un runtime React dans un projet Angular n'exige pas l'overlay React. Reste : le contenu adapté de l'overlay n'est pas jugé. Python, Go et Rust ont maintenant leur overlay (voir « Overlays techno »). |
| G6 | PARTIEL | Étiquettes de source contrôlées en forme seulement | Corrigé le 2026-12-21 : `rule-statuses` refuse une ligne citée vide ou réduite à une accolade, une ligne qui ne partage aucun mot avec la règle à ±2 lignes, un `[imposed: common sense]` et lit les règles numérotées. Reste : une règle peut citer une ligne voisine qui partage un mot sans la justifier ; seul le relecteur le voit. |
| G7 | CORRIGÉ | Gates : glob vide, `severity: warn`, `§Q` | Fermé : une section inexistante est refusée. Corrigé le 2026-12-21 : un préfixe de section doit être un mot entier ou une racine d’au moins 6 lettres, zéro gate fait échouer `gates-resolve`, un gate `warn` exige `reason:` (3 mots), un glob dont l'extension n'existe pas dans un projet d'au moins 20 fichiers échoue. Reste : un glob vers une extension absente est accepté dans un petit projet qui n'a pas encore ses fichiers. |
| G8 | CORRIGÉ | `{{…}}` entre backticks | `FAIL placeholders … security.md:7 {{npm run lint}}` |
| G9 | CORRIGÉ | Plafond 150 lignes sous la taille des templates | `file-max-lines: 500` ; le plus grand template fait 359 lignes ; `tests/templates.test.ts` passe. |
| G10 | CORRIGÉ | Une raison d'un caractère échappe un domaine optionnel | Corrigé le 2026-12-21 : `--reason` demande 3 mots, `pg`, `mysql2`, `mongodb` et les autres pilotes de base déclenchent data-and-state et database-migrations, `performance` suit les frameworks UI et serveur. Reste : un signal absent de la liste passe. Réact, express, `bullmq`, `.tf`, `next-auth`, `@anthropic-ai/sdk` sont détectés. |
| G11 | CORRIGÉ | `baseline` écrase sans humain | « a baseline is already recorded », exit 4 ; `--update` sans TTY : exit 4. |
| G12 | CORRIGÉ | Profil guest : `.rulesmith/` exclu de Git, règles jamais vérifiées en CI, `status` affiche « approved » | Corrigé le 2026-12-21 : `status` porte une section Guest et `ci_verifies_rules: false` (JSON), `init` dit que les règles restent sur la machine, le README le dit. Le profil reste un choix : il ne génère ni workflow ni fichier partagé. |
| G13 | PARTIEL | `waive` promet « commits may proceed » mais `check` bloque quand même | Corrigé le 2026-12-21 : un projet waived saute l'audit et les gates dans `check` et `verify`, `waive` dit ce qu'il fait (« chaque commit exige encore une revue propre »), `status` répond `waived` (exit 0, waiver dans le JSON), `doctor` avertit au lieu d'échouer, `approve` met fin au waiver, un fichier mal formé n'est pas lu comme un waiver. Reste : un waiver bien formé écrit à la main est accepté (C4, `verify --signers`). |

## Procédure du skill

| Constat | Statut | Détail |
|---|---|---|
| Messages qui invitent l'agent à s'arrêter | CORRIGÉ | `init`, `baseline`, `status` disent de continuer pendant que le propriétaire confirme. |
| « Covered » posé avant la rédaction | CORRIGÉ | Le statut vient après la rédaction (SKILL étape 4) et la CLI refuse un fichier absent ou vide. |
| Aucune trace de la partie B, de l'adoption, du rapport | PARTIEL | Le rapport est exigé (`notes:` et `omitted:` vérifiés). La partie B (jugement) et l'adoption ne laissent toujours rien que la CLI vérifie. |
| Renvois cassés | CORRIGÉ | Plus de `§Bootstrap` ni de `references/templates/` ; les étapes 0b, 4b, 5b existent ; l'audit lit désormais les renvois en code inline et entre sections (vingt cassés trouvés et corrigés dans les templates). |
| Règles du kit qui se contredisent | CORRIGÉ | `rule-file-template.md` dit que `adapted from` est refusé ; l'aide et `docs/cli.md` disent quinze contrôles. |

## Gate de commit et CI

La CI (`rulesmith verify`) est la seule barrière qui ne dépend pas de la machine de l'agent.

| ID | Statut | Constat | Preuve ou reste |
|---|---|---|---|
| C1 | CORRIGÉ | `verify --base <absente>` sort en 0 | `E-BASE-UNKNOWN`, exit 3, y compris en clone `--depth 1` |
| C2 | CORRIGÉ | Gates aveugles : `.gitattributes -diff`, octet NUL, `color.diff` | chaque variante : `FAIL … no-any`, exit 1 (non testé : `diff.external`) |
| C3 | OUVERT | Revue falsifiable : l'agent soumet un verdict « clean » et `areas_read` arbitraire | `review-store.ts` inchangé. Réponse : `verify --review` refait la revue en CI (opt-in, un modèle par exécution). Depuis le 2026-12-21, `doctor` avertit quand la CI lance `verify` sans `--signers`. |
| C4 | OUVERT | `rules-waiver.json` écrit à la main fait accepter toute modification | Le guard Claude Code bloque l'écriture ; rien ne l'empêche hors du guard. README « Limits ». Depuis le 2026-12-21, `doctor` avertit quand la CI lance `verify` sans `--signers`. |
| C5 | LIMITE DOCUMENTÉE | Trailer `Rulesmith-Reviewed` forgeable (nom + 12 caractères de `git write-tree`) | Sur du contenu qui viole une gate, `verify` échoue quand même ; le README ne prétend plus que la CI attrape un trailer forgé. |
| C6 | CORRIGÉ | `verify` ignore les merges | un merge qui apporte du contenu échoue sans trailer |
| C7 | CORRIGÉ | `profile` hors du hash ; une exception + un lock recalculé passent | Corrigé le 2026-12-21 : l'empreinte des exceptions et le profil sont dans `rules.lock` ; `owned` → `guest` demande une nouvelle approbation. Une exception avec un lock recalculé à la main reste le cas C4. |
| C8 | CORRIGÉ | Le guard Claude Code ne surveille que Bash | matcher `Bash\|PowerShell\|Write\|Edit\|MultiEdit\|NotebookEdit` ; `rules.lock`, waiver, config, `.git/hooks`, `settings.json` bloqués. Le workflow généré est protégé depuis C14, la casse est ignorée depuis N3. |
| C9 | CORRIGÉ | Windows, CLI hors PATH : le wrapper sort en 1 et tout passe | le wrapper refuse (exit 0 + deny) ; le plugin OpenCode refuse un commit sur toute erreur de CLI. |
| C10 | PARTIEL | Le parseur du guard laisse passer `{ git commit --no-verify; }`, `GIT.EXE`, `$K`, `--config-env`, `export GIT_CONFIG_*`, alias, `node -e`, `python -c`, `npm run`, `find -exec`, `rm .git//hooks/…` | Corrigé le 2026-12-21 : accolades et `if`, casse de la commande, `$VAR` portant un sous-commande, `--config-env`, `GIT_CONFIG_*`, alias `-c`, `find -exec`, `cmd /c`, `node -e` et `python -c` qui nomment un gate sauté ou un chemin protégé, doubles `/` et `/./`. Reste : un fichier de script, `npm run`, une variable qui contient toute la commande, un langage inconnu. README : le guard est une aide, la CI est la barrière. |
| C11 | CORRIGÉ | PowerShell analysé comme du shell POSIX | Corrigé le 2026-12-21 : lecture PowerShell dédiée (backslash littéral, backtick d'échappement), cmdlets et alias d'écriture et de suppression, `iex`, `Start-Process`, `-Command`, `-EncodedCommand` décodé, appels .NET d'écriture. Test : 13 formes bloquées, 4 formes saines autorisées. |
| C12 | PARTIEL | `hook uninstall` sans humain ; un faux CLI pointé par `.rulesmith/local/cli` | `uninstall` exige un humain (corrigé). Un faux CLI fait passer le commit local et `doctor` répond PASS ; la CI rattrape (pas de trailer, gates rejouées). |
| C13 | PARTIEL | Gates lexicales, ligne par ligne | Corrigé en partie le 2026-12-21 : un import coupé sur deux lignes est lu comme un seul, l'exemple de gate du skill lit `: any`, `as any`, `<any>` sur `{ts,tsx,mts,cts}`. Reste : les gates lisent les lignes ajoutées une par une, sans syntaxe ; une expression régulière mal écrite par le projet laisse passer. |
| C14 | CORRIGÉ | Aucun workflow CI généré ni vérifié par `doctor` ; `.github/workflows` non protégé | Corrigé le 2026-12-21. `sync` et `init` écrivent `.github/workflows/rulesmith.yml` (clone complet, CLI épinglée, `verify --base origin/${{ github.base_ref }}`) sur un projet GitHub où rien ne lance `rulesmith verify`, sans jamais remplacer un fichier. `doctor` : PASS si un workflow ou une pipeline (GitLab, Azure, CircleCI, Jenkins, Bitbucket, Drone) le lance, WARN sur un checkout superficiel ou si rien ne le lance ; le profil guest est exempté. Le guard protège le workflow généré. Reste : un workflow de l'équipe qui n'est pas celui-ci reste modifiable par l'agent (revue de code humaine). |
| C15 | PARTIEL | Pas de hook pre-push ni pre-merge-commit ; le relecteur « read-only » a `Bash` | Corrigé en partie le 2026-12-21 : un hook `pre-push` lance `verify` sur l'intervalle poussé (installé par `init` et `hook install`, vérifié par `doctor`). Reste : le relecteur garde `Bash`, dont il a besoin pour `rulesmith review`, et `git push --no-verify` saute le hook. |

Ce qui tient : `commit -a` et `commit <pathspec>` passent par la gate ; une section citée qui n'existe pas est refusée ; en profil `owned`, un CLI absent bloque (exit 3) ; une règle modifiée sans nouveau lock bloque (exit 4) ; les formes simples (`-n`, `--no-verify`, `-c core.hooksPath`, `sed -i`, `rm -rf .rulesmith`) sont bloquées ; un octet BOM sur l'entrée du guard n'ouvre plus rien (corrigé le 2026-12-21).

## Nouveaux constats (vérification du 2026-12-21)

| ID | Statut | Gravité | Constat |
|---|---|---|---|
| N1 | CORRIGÉ | Haute | **Omission en masse : CORRIGÉ le 2026-12-21.** Un script écrivait 7 fichiers d'une ligne, `omitted: x.md § <chaque section> — not needed here` pour tout le template, et `audit` répondait 15/15. Désormais `template-coverage` refuse une raison de moins de trois mots, la même raison sur plus de deux sections d'un fichier, et un fichier qui omet plus de la moitié des sections requises de son template, sauf entrée `exceptions.omissions` (fichier et raison) approuvée par le propriétaire et incluse dans le hash de l'approbation. Reste : un fichier peut garder ses sections avec une ligne creuse sous chaque titre ; seuls le relecteur et le propriétaire jugent le fond. |
| N2 | CORRIGÉ | Moyenne | `waive` et `status`/`check` se contredisent (voir G13) : corrigé le 2026-12-21, voir G13. |
| N3 | CORRIGÉ | Moyenne | Les chemins d'état du guard sont sensibles à la casse : corrigé le 2026-12-21 : les motifs de chemins protégés ignorent la casse, et `.RULESMITH/project/rules.lock` est bloqué. |
| N4 | OUVERT | Moyenne | `.rulesmith/rules/` est écrivable par le guard et seul `rules.lock` l'ancre ; sans `--signers`, ce lock se forge. |
| N5 | LIMITE DOCUMENTÉE | Basse | Le guard Claude Code laisse passer les éditions si la CLI plante (il refuse toujours un commit, un push et l'écriture d'un fichier de contrôle). Documenté. |
| N6 | LIMITE DOCUMENTÉE | Basse | Le `postinstall` écrit dans le vrai `~/.claude` et `~/.config/opencode` même avec `--prefix`. Documenté. |
| N8 | CORRIGÉ | Moyenne | Une gate qui bloque ne disait pas quoi faire : l'agent corrigeait le symptôme (cast, renommage, suppression). Corrigé le 2026-12-23 : `fix:` exigé et affiché. Une suppression sans raison est bloquée (`no-bare-suppression`). |
| N9 | CORRIGÉ | Haute | Rien n'empêchait l'agent de lancer une action irréversible (`git reset --hard`, `DROP TABLE`, `terraform destroy`, publication). Corrigé le 2026-12-23 : le guard refuse ces « one-way doors » ; le projet ajoute les siennes. Reste : un script qui les enveloppe passe s'il n'est pas nommé, comme pour C10. |
| N7 | LIMITE DOCUMENTÉE | Basse | `doctor` écrit sur stderr ; `check` dit « 0 gate(s) » quand aucune gate n'est déclarée ; l'audit ne juge pas le contenu (un jeu de règles creux mais complet en forme passe). Documenté. |

Corrigés pendant la vérification : octet BOM (guard et `review submit` aveugles sous PowerShell 5.1), `verify --review ""` ignoré, `--tool claude`, message de domaine manquant, comptage « quatorze contrôles ».

## Standards par domaine

Chaque template cite maintenant ses normes et a été revérifié contre les documents officiels (décembre 2026). Les écarts de l'audit initial sont fermés sauf mention.

### Domaines core (8)

| Domaine | Normes citées désormais |
|---|---|
| architecture | MADR 4.0, C4, arc42 |
| workflow | OWASP LLM Top 10 2025, contenu non fiable = donnée, vérification des paquets (slopsquatting), définition de fini avec doc et changelog |
| git-workflow | Conventional Commits 1.0 (`type!:`), SemVer 2.0, Keep a Changelog 1.1, protection de branche, CODEOWNERS, signature |
| quality-gates | SAST, scan de secrets, EPSS et CISA KEV, mutation, licences et SBOM |
| code-review | Google eng-practices, Conventional Comments, délai de réponse, code écrit par un agent |
| coding-standards | complexité, gestion d'erreurs (OWASP A10:2025) |
| security | ASVS 5.0.0 (niveau cible), OWASP Top 10:2025, RFC 9700 et RFC 10017, SSRF, IDOR, upload, CORS, HSTS |
| entry-file | agents.md, section sécurité, précédence des AGENTS.md imbriqués |

### Domaines optionnels (21)

accessibility (WCAG 2.2 AA, gate axe, EAA), ai-features (OWASP LLM Top 10 2025, EU AI Act), api-design (RFC 9110, 9457, 9745, OpenAPI 3.2), data-and-state (RFC 9110 ETag/If-Match), database-migrations (expand/contract), delivery-and-infrastructure (SLSA, durcissement des workflows, Pod Security Standards), dependency-security (CycloneDX 1.7, SLSA v1.2), design-system (DTCG 2025.10), error-codes (RFC 9457), errors-and-loading-states (RFC 9457, Retry-After, W3C Trace Context), external-system-contracts (OpenAPI, AsyncAPI 3.1, Pact), forms (autocomplete WHATWG, résumé d'erreurs), i18n (BCP 47, CLDR 49), messaging-and-jobs (outbox, consommateur idempotent, CloudEvents), observability (OpenTelemetry, W3C Trace Context), performance (Core Web Vitals, INP), personal-data (RGPD art. 5, 17, 20, 25, 32, 33), documentation (Diátaxis, MADR 4.0, exemples exécutés, build strict), cli-design (Command Line Interface Guidelines de clig.dev, NO_COLOR, XDG, conventions POSIX ; états des opérations longues, secrets hors des flags), testing, ui-components (ARIA APG).

### Overlays techno (16 + 4 variantes)

Corrigés sur les docs officielles : Next 16 (proxy.ts, APIs async, `next lint` supprimé, Server Actions = endpoints publics), Angular 22 (zoneless, `input()`, Vitest), React 19.3 et Compiler 1.0, TypeScript 6/7 et Node LTS, NestJS 12 (ESM, Standard Schema), Spring Boot 4 (`ProblemDetail`, `@MockitoBean`, Jackson 3, JSpecify, virtual threads), Expo SDK 58 et New Architecture, Flutter (codegen présenté comme décision), Python (pyproject, uv, ruff, typage, `asyncio.TaskGroup`), Go 1.27 (modules, erreurs, concurrence, golangci-lint v2, `govulncheck`), Rust (édition 2024, `rust-version`, table `[lints]`, `unsafe` documenté), .NET 11 et 10 LTS (`global.json`, nullable, Central Package Management, NuGet Audit, `TimeProvider`, Problem Details), Kotlin 2.4 (toolchain, concurrence structurée, `runCatching` et annulation, detekt), Vue 3.5 (`<script setup>`, `defineModel`, Pinia, section Nuxt ; Vapor Mode laissé en décision), Svelte 5 et SvelteKit (runes, snippets, env privé, actions de formulaire), Express 5 (promesses rejetées, syntaxe de chemin path-to-regexp 8, `trust proxy`). Variantes : client-state-library, mui, nextjs-pages-router, ssr-hybrid.

### Domaines seniors de l'audit initial

| Domaine | Statut |
|---|---|
| Conception et versionnement d'API | CORRIGÉ : `api-design` |
| Observabilité et logs | CORRIGÉ : `observability` |
| Base de données et migrations | CORRIGÉ : `database-migrations` |
| Vie privée et RGPD | CORRIGÉ : `personal-data` |
| CI/CD et release | PARTIEL : `delivery-and-infrastructure` (section Release and Rollback) et git-workflow ; pas de template DORA |
| Documentation (Diátaxis, MADR) | CORRIGÉ : `documentation` (les quatre types, MADR via `architecture.md`, référence générée, exemples exécutés, build strict) |

Ajoutés le 2026-12-23 : .NET, Kotlin, Vue, Svelte et Express. Un signal peut nommer les overlays qui l'absorbent (`unless`) : Kotlin dans le dossier natif d'une app Flutter ou Expo, Express sous NestJS et React dans Angular ne sont pas exigés. Les cinq sont tirés de la documentation, jamais appliqués à un vrai projet.

## SKILL.md contre le skill forge-rules d'origine

Les dix écarts sont fermés : le template est la source (copier, supprimer GENERATOR NOTES, remplir, ne jamais réordonner ; supprimer une section est permis, la réécrire non) ; `rule-file-template.md` est le repli ; plus de balise obligatoire ni de ligne `adapted from` ; Reference map rétablie avec le dossier `templates/` ; renvois résolus ; chemin des templates corrigé ; plafond à 500 lignes ; rapport exigé ; phrase sur la langue rétablie ; `error-codes` repris et aligné sur RFC 9457.

Ajouts depuis : le skill lit les GENERATOR NOTES avant de remplir (une ligne `notes:` par template, vérifiée par l'audit) ; `init` copie le skill dans le projet et le skill lit `.rulesmith/local/cli` ; `rulesmith setup` l'installe globalement.

## Priorités restantes

Les priorités de l'audit initial sont toutes traitées, et les overlays .NET, Kotlin, Vue, Svelte et Express sont ajoutés (2026-12-23). Reste : les points ouverts ci-dessous, et appliquer chaque overlay tiré de la documentation à un vrai projet pour corriger ce qui s'avère faux.

Ouverts, laissés tels quels : C3 et C4 (revue et waiver falsifiables sans `--signers`, dit dans le README) et N4 (`.rulesmith/rules/` ancré par le seul `rules.lock`) ; ils demandent une signature, pas du code de plus. Partiels, avec leur reste dans le tableau : G4, G6, G13, C10, C12, C13, C15.

## Sources et méthode

- Audit initial : rulesmith 0.2.0, commit `265452e`, 17 décembre 2026, six sous-agents (trois en attaque, trois en recherche web) et revérification des points clés dans le code.
- Vérification : HEAD `5adc974`, 21 décembre 2026, un agent indépendant (les corrections G1, G5, G6, G12, G13, C10, C11, C14, N1 à N3, de `5e641fa` à `09fdbec`, sont vérifiées par des tests, pas rejouées par un agent indépendant), projets jetables, `RULESMITH_HOME` isolé. Non testé : `diff.external` avec `verify`, la signature `--signers` sur une vraie clé, un vrai terminal pour `approve`, le comportement d'OpenCode à l'exécution.
- Tests : 205 passent (`npm test`), plus deux passages de bout en bout sur le paquet installé.
- Pages inaccessibles lors de l'audit : EUR-Lex et iso.org (dates EAA tirées de nda.ie et Travers Smith). RFC 10017 : numéro et date lus sur la seule page datatracker. Édition OWASP LLM Top 10 2026 et Agentic Top 10 2026 non lues.
