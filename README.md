<div align="center">

# 📈 Sports Intelligence

**Honest, backtested win probabilities for football, basketball and tennis, built only on free public data.**

[![Live app](https://img.shields.io/badge/live%20app-open-0f172a?style=for-the-badge&logo=vercel&logoColor=white)](https://frontend-henna-rho-72.vercel.app)

[![ci](https://github.com/gtsulaia09/sports-intel-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/gtsulaia09/sports-intel-engine/actions/workflows/ci.yml)
[![refresh-data](https://github.com/gtsulaia09/sports-intel-engine/actions/workflows/refresh-data.yml/badge.svg)](https://github.com/gtsulaia09/sports-intel-engine/actions/workflows/refresh-data.yml)
![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Models](https://img.shields.io/badge/models-Elo%20%C2%B7%20Dixon%E2%80%93Coles%20%C2%B7%20stacking-8b5cf6)
![Not betting advice](https://img.shields.io/badge/research%20tool-not%20betting%20advice-f59e0b)

⚽ 13 football leagues · 🏀 NBA, EuroLeague, EuroCup · 🎾 ATP / WTA

[English](#english) · [ქართული](#ქართული)

</div>

---

## English

### About

Sports Intelligence gives honest, backtested win probabilities for football (13 leagues), the NBA, EuroLeague/EuroCup and ATP/WTA tennis. The interface is available in English and Russian, with a language switch in the header.

Everything runs on free public data: no API keys, no database and no paid services.

### What it does

- **Dashboard and Predictions**: upcoming matches with model probabilities and a graded pick (strong pick, lean, or toss-up with no pick), filterable by sport, competition and confidence.
- **Match events (football)**: a bookmaker-style market board for every match — full over/under ladders (match total, each team, handicap) for goals, 1st/2nd-half goals, corners, cards, fouls, shots on target and shots, plus specials (both teams to score, HT/FT, half results, 3-way handicaps, most corners/cards/fouls/shots, odd/even, red cards, double chance, draw no bet). Every line shows the model probability and fair odds, all from real match statistics and scored with the same walk-forward backtest. Offsides, throw-ins, goal kicks and player markets are not forecast because no free source publishes them.
- **Event page**: all models side by side, context (ratings, rest, form), and a what-if panel to shift ratings manually.
- **Model performance**: walk-forward backtests with confidence intervals, calibration charts, per-season and per-competition results, and how often each confidence tier was right on the untouched test window. Football is compared with de-vigged average closing odds, the NBA with the de-vigged opening line, EuroLeague and tennis with a base-rate baseline.
- **Ratings**: current Elo tables.
- **Forward ledger**: upcoming forecasts are locked into a hash-chained, append-only log before kick-off and settled afterwards.
- **Data and method**: sources, method and known limits.

Where free odds exist (football, NBA) the published forecast is a calibrated blend of the statistical models and the pre-match odds; it essentially matches the market rather than beating it. The app says so plainly: it is a research tool, not betting advice. See `docs/ACCURACY_AUDIT.md` for the latest before/after audit.

### Getting started

You need [Node.js](https://nodejs.org) 20 or newer (22 LTS recommended), npm and git.

1. Clone the repository:

   ```bash
   git clone https://github.com/gtsulaia09/sports-intel-engine.git
   ```

   ```bash
   cd sports-intel-engine/frontend
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the development server:

   ```bash
   npm run dev -- -p 4287
   ```

4. Open http://localhost:4287 in your browser.

Forecasts are read from the JSON artifacts in `frontend/data/`, which are committed, so the app works right away without downloading anything.

To run the production build instead:

```bash
npm run build
```

```bash
npm start -- -p 4287
```

### Refresh the data and run the checks

Run these from `frontend/`:

```bash
npm run data:refresh   # download, backtest, predict, extend the ledger
npm run data:retune    # same, and re-tune hyper-parameters (slower)
npm run typecheck && npm run lint && npm run check:i18n && npm test
npm run audit:accuracy # before/after accuracy table on a frozen data snapshot
```

`.github/workflows/refresh-data.yml` refreshes the data every six hours and commits the result.

### Deploy

Import the repository on Vercel with **Root Directory** set to `frontend`. Data updates arrive as commits from the scheduled workflow every six hours.

To enable the header **Update** button on Vercel to trigger an on-demand data refresh, add an environment variable `DATA_REFRESH_GITHUB_TOKEN` in Vercel (**Project Settings → Environment Variables**) with a GitHub Fine-Grained Personal Access Token that has **Actions: Read and write** permission on this repository, then redeploy.

### Troubleshooting

If the project lives in an iCloud-synced folder (for example the macOS Desktop), iCloud can create copies such as `cache-life.d 2.ts` inside `frontend/.next`, which makes `npm run typecheck` fail with "Duplicate identifier" errors. Delete `frontend/.next` or keep the project outside synced folders.

### Layout

- `frontend/src/app`: pages and `/api/v1/health`, `/api/v1/predictions`.
- `frontend/src/lib/ml`: Elo, Dixon–Coles, logistic, calibrated stacking, confidence tiers, football event markets, metrics, de-vigging.
- `frontend/tests`: unit tests, including walk-forward no-leakage checks.
- `frontend/src/lib/i18n`: English and Russian messages, formatters, switcher support.
- `frontend/scripts/pipeline`: free-source loaders and the artifact runner.
- `frontend/scripts/audit`: before/after accuracy audit.
- `frontend/data`: tuning, ledger, stored odds and generated artifacts.
- `docs`: data sources, evaluation protocol, methodology, accuracy audit.

---

## ქართული

### აღწერა

Sports Intelligence გთავაზობთ გამჭვირვალე, ისტორიულ მონაცემებზე შემოწმებულ მოგების ალბათობებს ფეხბურთისთვის (13 ლიგა), NBA-სთვის, ევროლიგისა და ევროთასისთვის, ასევე ATP/WTA ჩოგბურთისთვის. ინტერფეისი ხელმისაწვდომია ინგლისურ და რუსულ ენებზე (ენის გადამრთველი ზედა პანელშია).

ყველაფერი მუშაობს უფასო საჯარო მონაცემებზე: არ არის საჭირო API გასაღებები, მონაცემთა ბაზა ან ფასიანი სერვისები.

### რას აკეთებს

- **მთავარი გვერდი და პროგნოზები**: მომავალი მატჩები მოდელის ალბათობებით და შეფასებული არჩევანით (ძლიერი არჩევანი, მიდრეკილება ან თანაბარი მატჩი არჩევანის გარეშე); ფილტრი სპორტის, ტურნირისა და სანდოობის მიხედვით.
- **მატჩის მოვლენები (ფეხბურთი)**: ბუკმეკერის სტილის ბაზრების დაფა ყველა მატჩისთვის — მეტი/ნაკლების სრული ხაზები (მატჩის ტოტალი, თითოეული გუნდი, ფორა) გოლებისთვის, პირველი და მეორე ტაიმის გოლებისთვის, კუთხურებისთვის, ბარათებისთვის, ჯარიმებისთვის, კარში დარტყმებისა და დარტყმებისთვის, ასევე სპეციალური ბაზრები (ორივე გუნდი გაიტანს, ტაიმი/მატჩი, ტაიმების შედეგი, სამშედეგიანი ფორა, მეტი კუთხური/ბარათი/ჯარიმა/დარტყმა, კენტი/ლუწი, წითელი ბარათი, ორმაგი შედეგი, ფრეზე გაყრა). ყველა ხაზზე ჩანს მოდელის ალბათობა და სამართლიანი კოეფიციენტი; ყველაფერი რეალურ სტატისტიკას ეყრდნობა და იმავე ქრონოლოგიური ბექტესტით მოწმდება. ოფსაიდები, აუტები, კარიდან დარტყმები და მოთამაშეების ბაზრები არ პროგნოზირდება, რადგან მათთვის უფასო წყარო არ არსებობს.
- **მატჩის გვერდი**: ყველა მოდელი გვერდიგვერდ, კონტექსტი (რეიტინგები, დასვენების დღეები, ფორმა) და „რა მოხდება, თუ“ პანელი რეიტინგების ხელით შესაცვლელად.
- **მოდელების ხარისხი**: ქრონოლოგიური (walk-forward) ბექტესტები ნდობის ინტერვალებით, კალიბრაციის გრაფიკები, შედეგები სეზონებისა და ტურნირების მიხედვით და ის, თუ რამდენად ხშირად გამართლდა სანდოობის თითოეული დონე ხელშეუხებელ სატესტო პერიოდზე. ფეხბურთი შედარებულია საშუალო დახურვის კოეფიციენტებთან (მარჟის გარეშე), NBA — გახსნის ხაზთან, ევროლიგა და ჩოგბურთი — საბაზისო სიხშირეებთან.
- **რეიტინგები**: მიმდინარე Elo ცხრილები.
- **პროგნოზების ჟურნალი**: მომავალი პროგნოზები მატჩის დაწყებამდე ფიქსირდება ჰეშ-ჯაჭვით დაცულ ჟურნალში, რომელშიც მხოლოდ ახალი ჩანაწერების დამატებაა შესაძლებელი; შედეგი მოგვიანებით ემატება.
- **მონაცემები და მეთოდი**: წყაროები, მეთოდი და ცნობილი შეზღუდვები.

სადაც უფასო კოეფიციენტები არსებობს (ფეხბურთი, NBA), გამოქვეყნებული პროგნოზი სტატისტიკური მოდელებისა და მატჩამდელი კოეფიციენტების კალიბრებული ნაზავია: ის პრაქტიკულად ემთხვევა ბაზარს და არ ამტკიცებს, რომ მას აჯობებს. ეს კვლევითი ინსტრუმენტია და არა ფსონების რჩევა. ბოლო აუდიტი „მანამდე/შემდეგ“ იხილეთ ფაილში `docs/ACCURACY_AUDIT.md`.

### პროექტის გაშვება

საჭიროა [Node.js](https://nodejs.org) 20 ან უფრო ახალი ვერსია (რეკომენდებულია 22 LTS), npm და git.

1. რეპოზიტორიის კლონირება:

   ```bash
   git clone https://github.com/gtsulaia09/sports-intel-engine.git
   ```

   ```bash
   cd sports-intel-engine/frontend
   ```

2. დამოკიდებულებების დაყენება:

   ```bash
   npm install
   ```

3. დეველოპერული სერვერის გაშვება:

   ```bash
   npm run dev -- -p 4287
   ```

4. გახსენით ბრაუზერში http://localhost:4287.

პროგნოზები იკითხება `frontend/data/` საქაღალდის JSON ფაილებიდან, რომლებიც უკვე რეპოზიტორიაშია, ამიტომ აპლიკაცია მაშინვე მუშაობს და პირველი გაშვებისთვის მონაცემების ჩამოტვირთვა საჭირო არ არის.

პროდაქშენ ვერსიის გასაშვებად:

```bash
npm run build
```

```bash
npm start -- -p 4287
```

### მონაცემების განახლება და შემოწმება

გაუშვით `frontend/` საქაღალდიდან:

```bash
npm run data:refresh   # ჩამოტვირთვა, ბექტესტი, პროგნოზები, ჟურნალის გაგრძელება
npm run data:retune    # იგივე + ჰიპერპარამეტრების ხელახალი შერჩევა (უფრო ნელია)
npm run typecheck && npm run lint && npm run check:i18n && npm test
npm run audit:accuracy # სიზუსტის ცხრილი „მანამდე/შემდეგ“ ფიქსირებულ მონაცემებზე
```

`.github/workflows/refresh-data.yml` მონაცემებს ყოველ ექვს საათში ანახლებს და შედეგს რეპოზიტორიაში ინახავს.

### განთავსება

Vercel-ზე დააიმპორტეთ რეპოზიტორია და **Root Directory** მიუთითეთ `frontend`. მონაცემების განახლებები რეპოზიტორიაში ავტომატური commit-ებით ხვდება ყოველ 6 საათში.

იმისთვის, რომ Vercel-ზე ზედა პანელის **Update** ღილაკმა მონაცემების განახლება მოთხოვნით გაუშვას, Vercel-ის გარემოს ცვლადებში (**Project Settings → Environment Variables**) დაამატეთ `DATA_REFRESH_GITHUB_TOKEN` — GitHub Fine-Grained Personal Access Token, რომელსაც ამ რეპოზიტორიაზე აქვს **Actions: Read and write** უფლება, შემდეგ კი ხელახლა დადეპლოით.

### ხშირი პრობლემა

თუ პროექტი iCloud-თან სინქრონიზებულ საქაღალდეშია (მაგალითად, macOS-ის Desktop), iCloud-მა შეიძლება `frontend/.next`-ში შექმნას `cache-life.d 2.ts` ტიპის ასლები, რის გამოც `npm run typecheck` აგდებს შეცდომას „Duplicate identifier“. წაშალეთ `frontend/.next` საქაღალდე ან შეინახეთ პროექტი არასინქრონიზებულ საქაღალდეში.

### სტრუქტურა

- `frontend/src/app`: გვერდები და `/api/v1/health`, `/api/v1/predictions`.
- `frontend/src/lib/ml`: Elo, Dixon–Coles, ლოგისტიკური რეგრესია, კალიბრებული სტეკინგი, სანდოობის დონეები, ფეხბურთის მატჩის მოვლენები, მეტრიკები, მარჟის მოცილება.
- `frontend/tests`: ერთეულოვანი ტესტები, მათ შორის მომავლის მონაცემების გაჟონვის შემოწმება.
- `frontend/src/lib/i18n`: ინგლისური და რუსული ტექსტები, ფორმატირება, ენის გადამრთველი.
- `frontend/scripts/pipeline`: უფასო წყაროების ჩამტვირთავები და არტეფაქტების გენერატორი.
- `frontend/scripts/audit`: სიზუსტის აუდიტი „მანამდე/შემდეგ“.
- `frontend/data`: პარამეტრები, ჟურნალი, შენახული კოეფიციენტები და გენერირებული არტეფაქტები.
- `docs`: მონაცემთა წყაროები, შეფასების პროტოკოლი, მეთოდოლოგია, სიზუსტის აუდიტი.
