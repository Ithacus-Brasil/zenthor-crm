import { execFileSync } from 'node:child_process';
import { access, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const appDirectory = path.resolve(scriptDirectory, '..');
const repositoryRoot = path.resolve(appDirectory, '../..');
const configPath = path.join(appDirectory, 'ui-shots.config.json');
const viewports = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
];
const layoutViewports = [...viewports, { width: 1280, height: 600 }];
const layoutRoutes = [
  { name: 'conversas', route: '/conversas' },
  { name: 'contatos', route: '/contatos' },
  { name: 'pipeline', route: '/pipeline', standardTitle: true },
  { name: 'agenda', route: '/agenda', standardTitle: true },
  { name: 'tarefas', route: '/tarefas', standardTitle: true },
  { name: 'estoque', route: '/estoque', standardTitle: true },
  { name: 'painel', route: '/painel', standardTitle: true },
  { name: 'ia', route: '/ia', layoutTitle: true },
  { name: 'ajustes', route: '/ajustes' },
  { name: 'contatos-novo', route: '/contatos/novo' },
  { name: 'estoque-novo', route: '/estoque/novo' },
  { name: 'ajustes-custos', route: '/ajustes/custos' },
  { name: 'ajustes-etiquetas', route: '/ajustes/etiquetas' },
  { name: 'ajustes-loja', route: '/ajustes/loja', layoutTitle: true },
  {
    name: 'ajustes-mensagens-automaticas',
    route: '/ajustes/mensagens-automaticas',
  },
  {
    name: 'ajustes-motivos-de-perda',
    route: '/ajustes/motivos-de-perda',
  },
  { name: 'ajustes-origens', route: '/ajustes/origens' },
  { name: 'ajustes-pipeline', route: '/ajustes/pipeline' },
  { name: 'ajustes-respostas-rapidas', route: '/ajustes/respostas-rapidas' },
  { name: 'ajustes-sistema', route: '/ajustes/sistema' },
  { name: 'ajustes-usuarios', route: '/ajustes/usuarios' },
  { name: 'ajustes-whatsapp', route: '/ajustes/whatsapp', layoutTitle: true },
  { name: 'ia-cidades', route: '/ia/cidades', layoutTitle: true },
  { name: 'ia-instrucoes', route: '/ia/instrucoes', layoutTitle: true },
  { name: 'ia-loja', route: '/ia/loja', layoutTitle: true },
  { name: 'ia-pagamento', route: '/ia/pagamento', layoutTitle: true },
  { name: 'ia-passagem', route: '/ia/passagem', layoutTitle: true },
  {
    name: 'ia-perguntas-frequentes',
    route: '/ia/perguntas-frequentes',
    layoutTitle: true,
  },
  { name: 'ia-qualificacao', route: '/ia/qualificacao', layoutTitle: true },
  { name: 'ia-registros', route: '/ia/registros', layoutTitle: true },
  { name: 'ia-regras', route: '/ia/regras', layoutTitle: true },
  { name: 'ia-tom-de-voz', route: '/ia/tom-de-voz', layoutTitle: true },
];

function parseArguments(args) {
  const options = { before: undefined, layout: false, routes: undefined };
  const normalizedArgs = args[0] === '--' ? args.slice(1) : args;

  for (let index = 0; index < normalizedArgs.length; index += 1) {
    const argument = normalizedArgs[index];
    if (argument === '--layout') {
      options.layout = true;
    } else if (argument === '--routes') {
      const value = normalizedArgs[index + 1];
      if (!value) throw new Error('--routes requires a comma-separated list.');
      options.routes = value.split(',').map((name) => name.trim());
      index += 1;
    } else if (argument === '--before') {
      const value = normalizedArgs[index + 1];
      if (!value) throw new Error('--before requires a directory.');
      options.before = path.resolve(repositoryRoot, value);
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }

  return options;
}

async function waitForVisualReadiness(
  page,
  { waitForNetworkIdle = true } = {},
) {
  if (waitForNetworkIdle) {
    await page.waitForLoadState('networkidle');
  }
  await Promise.race([
    page
      .locator(
        '[data-slot="whatsapp-banner"], [data-slot="whatsapp-banner-spacer"]',
      )
      .waitFor({ state: 'attached', timeout: 1500 })
      .catch(() => undefined),
    page.waitForTimeout(1500),
  ]);
  await evaluateAfterNavigation(page, () =>
    document.fonts.ready.then(() => true),
  );
}

async function evaluateAfterNavigation(page, callback) {
  try {
    return await page.evaluate(callback);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes('Execution context was destroyed')
    ) {
      throw error;
    }
    await page.waitForLoadState('networkidle');
    return page.evaluate(callback);
  }
}

async function hideNextDevIndicator(page) {
  try {
    await page.addStyleTag({
      content: 'nextjs-portal { display: none !important; }',
    });
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes('Execution context was destroyed')
    ) {
      throw error;
    }
  }
}

async function waitForUiServer(baseUrl) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(new URL('/login', baseUrl));
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`UI server did not recover at ${baseUrl}.`);
}

async function gotoWithRetry(page, url, baseUrl, waitUntil = 'networkidle') {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await page.goto(url, { waitUntil });
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !/ERR_CONNECTION_(RESET|REFUSED)/.test(error.message) ||
        attempt === 2
      ) {
        throw error;
      }
      await waitForUiServer(baseUrl);
    }
  }
  return null;
}

async function resolveDynamicRoute(page, route) {
  if (route.openUserMenu) {
    await page.getByRole('button', { name: 'Menu do usuário' }).click();
  }

  if (route.resolve === 'first-contact') {
    const link = page.locator('tbody tr a[href^="/contatos/"]').first();
    await link.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForURL(
        (url) =>
          url.pathname.startsWith('/contatos/') &&
          url.pathname.split('/').filter(Boolean).length === 2,
      ),
      link.click(),
    ]);
  }

  if (route.resolve === 'first-conversation') {
    const link = page.locator('a[href^="/conversas/"]').first();
    await link.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForURL(
        (url) =>
          url.pathname.startsWith('/conversas/') &&
          url.pathname.split('/').filter(Boolean).length === 2,
      ),
      link.click(),
    ]);
    await page
      .locator('textarea')
      .waitFor({ state: 'visible', timeout: 15000 });
  }

  if (route.resolve === 'first-model') {
    const link = page
      .locator('[data-slot="card"] a[href^="/estoque/"]')
      .first();
    await link.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForURL(
        (url) =>
          url.pathname.startsWith('/estoque/') &&
          ![
            '/estoque/arquivos',
            '/estoque/historico',
            '/estoque/novo',
          ].includes(url.pathname),
      ),
      link.click(),
    ]);
    await page.locator('main h1').waitFor({ state: 'visible', timeout: 15000 });
  }

  if (route.resolve === 'saved-list') {
    const link = page
      .getByRole('link', { name: /Perdidos por preço · últimos 60 dias/ })
      .first();
    await link.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForURL(
        (url) =>
          url.pathname.startsWith('/contatos/listas/') &&
          url.pathname.split('/').filter(Boolean).length === 3,
      ),
      link.click(),
    ]);
    await page
      .getByRole('heading', { name: /Perdidos por preço/ })
      .waitFor({ state: 'visible' });
    await page.locator('table tbody tr').first().waitFor({ state: 'visible' });
  }
}

async function openRoute(page, route, baseUrl) {
  await gotoWithRetry(page, new URL(route.route, baseUrl).toString(), baseUrl);
  await hideNextDevIndicator(page);
  await resolveDynamicRoute(page, route);
  await hideNextDevIndicator(page);
  await waitForVisualReadiness(page);
}

async function openLayoutRoute(page, route, baseUrl) {
  await gotoWithRetry(
    page,
    new URL(route.route, baseUrl).toString(),
    baseUrl,
    'commit',
  );
  await page.locator('aside.sidebar-shell').waitFor({ state: 'visible' });
  if (route.standardTitle || route.layoutTitle) {
    await page
      .locator('[data-layout-origin] h1')
      .last()
      .waitFor({ state: 'visible' });
  }
  await Promise.race([
    page
      .locator(
        '[data-slot="whatsapp-banner"], [data-slot="whatsapp-banner-spacer"]',
      )
      .waitFor({ state: 'attached', timeout: 1500 })
      .catch(() => undefined),
    page.waitForTimeout(1500),
  ]);
  await page
    .waitForFunction(() => document.fonts.status === 'loaded', {
      timeout: 3000,
    })
    .catch(() => undefined);
}

async function login(context, baseUrl, email, password) {
  const page = await context.newPage();
  await page.setViewportSize(viewports[0]);
  await gotoWithRetry(page, new URL('/login', baseUrl).toString(), baseUrl);
  await page.getByLabel('E-mail').fill(email);
  await page.locator('#password').fill(password);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/login'),
    page.getByRole('button', { name: 'Entrar' }).click(),
  ]);
  await waitForVisualReadiness(page);
  await page.close();
}

function imageDimensions(image) {
  if (image.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error('UI shot comparisons require PNG images.');
  }
  return {
    height: image.readUInt32BE(20),
    width: image.readUInt32BE(16),
  };
}

async function imageColumn(label, imagePath, displayHeight) {
  const image = await readFile(imagePath);
  const { height, width } = imageDimensions(image);
  const displayWidth = Math.round((width / height) * displayHeight);

  return {
    displayWidth,
    html: `<section class="column"><h2>${label}</h2><img alt="${label}" height="${displayHeight}" src="data:image/png;base64,${image.toString('base64')}" width="${displayWidth}"></section>`,
  };
}

async function createComparison({
  afterPath,
  beforePath,
  context,
  designPath,
  outputPath,
  viewport,
}) {
  const columns = [];
  if (designPath) {
    columns.push(await imageColumn('Design', designPath, viewport.height));
  }
  if (beforePath) {
    columns.push(await imageColumn('Antes', beforePath, viewport.height));
  }
  columns.push(await imageColumn('Depois', afterPath, viewport.height));

  const gap = 24;
  const padding = 24;
  const totalWidth =
    padding * 2 +
    columns.reduce((total, column) => total + column.displayWidth, 0) +
    gap * (columns.length - 1);
  const totalHeight = viewport.height + padding * 2 + 18 + 8;
  const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <style>
      * { box-sizing: border-box; }
      html, body { margin: 0; background: #fff; }
      body { width: max-content; font: 14px/18px Arial, sans-serif; color: #001d3d; }
      main { display: flex; align-items: flex-start; gap: ${gap}px; padding: ${padding}px; }
      .column { flex: none; width: max-content; }
      h2 { margin: 0 0 8px; font: 500 14px/18px Arial, sans-serif; }
      img { display: block; height: ${viewport.height}px; width: auto; object-fit: contain; background: #fff; }
    </style>
  </head>
  <body><main>${columns.map((column) => column.html).join('')}</main></body>
</html>`;
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: totalWidth, height: totalHeight });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() =>
      Promise.all(
        Array.from(document.images, (image) =>
          image.decode().catch(() => undefined),
        ),
      ),
    );
    await page.screenshot({ path: outputPath, fullPage: true });
  } finally {
    await page.close();
  }
}

async function expandGalleryForFullPage(page) {
  await page.locator('[data-ui-gallery]').evaluate((gallery) => {
    let scrollContainer = gallery.parentElement;
    while (scrollContainer && scrollContainer !== document.body) {
      const style = getComputedStyle(scrollContainer);
      if (
        scrollContainer.scrollHeight > scrollContainer.clientHeight &&
        ['auto', 'scroll'].includes(style.overflowY)
      ) {
        const expandedHeight = scrollContainer.scrollHeight;
        let ancestor = scrollContainer;
        while (ancestor && ancestor !== document.body) {
          ancestor.style.setProperty(
            'height',
            `${expandedHeight}px`,
            'important',
          );
          ancestor.style.setProperty('max-height', 'none', 'important');
          ancestor.style.setProperty('overflow', 'visible', 'important');
          ancestor = ancestor.parentElement;
        }
        document.documentElement.style.setProperty(
          'height',
          'auto',
          'important',
        );
        document.body.style.setProperty('height', 'auto', 'important');
        return;
      }
      scrollContainer = scrollContainer.parentElement;
    }
  });
}

async function runLayoutInvariants({
  beforeDirectory,
  context,
  baseUrl,
  outputDirectory,
}) {
  const results = [];

  for (const viewport of layoutViewports) {
    for (const route of layoutRoutes) {
      const page = await context.newPage();
      try {
        await page.setViewportSize(viewport);
        console.log(
          `Checking ${route.name} at ${viewport.width}x${viewport.height}`,
        );
        try {
          await openLayoutRoute(page, route, baseUrl);
        } catch (error) {
          if (error instanceof Error) {
            throw new Error(
              `Failed to open ${route.name} at ${viewport.width}x${viewport.height}: ${error.message}`,
              { cause: error },
            );
          }
          throw error;
        }
        const measurement = await evaluateAfterNavigation(page, async () => {
          const nextFrame = () =>
            new Promise((resolve) => requestAnimationFrame(resolve));
          const sidebar = document.querySelector('aside.sidebar-shell');
          const metrics = (element) => {
            if (!element) return null;
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return {
              clientHeight: element.clientHeight,
              height: rect.height,
              overflowY: style.overflowY,
              scrollHeight: element.scrollHeight,
              top: rect.top,
            };
          };
          const heading = [
            ...document.querySelectorAll('[data-layout-origin] h1'),
          ].at(-1);
          const headingRect = heading?.getBoundingClientRect();
          const headingOrigin = heading?.closest('[data-layout-origin]');
          const originRect = headingOrigin?.getBoundingClientRect();
          const documentHeight = document.documentElement.scrollHeight;
          const viewportHeight = window.innerHeight;
          const h1Left = headingRect?.left ?? null;
          const h1Top = headingRect?.top ?? null;

          window.scrollTo(0, 10_000);
          await nextFrame();
          const sidebarTopAfterWindowScroll =
            sidebar?.getBoundingClientRect().top ?? null;

          const scrollContainers = [
            ...document.querySelectorAll('[data-layout-scroll]'),
          ];
          for (const container of scrollContainers) {
            container.scrollTop = container.scrollHeight;
          }
          await nextFrame();

          return {
            documentHeight,
            h1Left,
            h1Top,
            h1RelativeLeft:
              headingRect && originRect
                ? headingRect.left - originRect.left
                : null,
            h1RelativeTop:
              headingRect && originRect
                ? headingRect.top - originRect.top
                : null,
            layoutMetrics: {
              body: metrics(document.body),
              html: metrics(document.documentElement),
              main: metrics(sidebar?.nextElementSibling),
              origin: metrics(document.querySelector('[data-layout-origin]')),
              scrollContainers: scrollContainers.map(metrics),
              shell: metrics(sidebar?.parentElement),
            },
            sidebarTopAfterMainScroll:
              sidebar?.getBoundingClientRect().top ?? null,
            sidebarTopAfterWindowScroll,
            windowScrollYAfterWindowScroll: window.scrollY,
            viewportHeight,
          };
        });
        const result = {
          ...measurement,
          route: route.name,
          standardTitle: Boolean(route.standardTitle),
          viewport: `${viewport.width}x${viewport.height}`,
        };
        results.push(result);

        if (
          route.name === 'contatos-novo' &&
          viewport.width === 1280 &&
          viewport.height === 600
        ) {
          const filename = 'contatos-novo-1280x600.png';
          const screenshotPath = path.join(outputDirectory, filename);
          await page.screenshot({
            animations: 'disabled',
            path: screenshotPath,
          });
          if (beforeDirectory) {
            const beforePath = path.join(beforeDirectory, filename);
            await access(beforePath);
            const comparisonPath = path.join(
              outputDirectory,
              'contatos-novo-1280x600-compare.png',
            );
            await createComparison({
              afterPath: screenshotPath,
              beforePath,
              context,
              outputPath: comparisonPath,
              viewport,
            });
            result.comparison = comparisonPath;
          }
          result.screenshot = screenshotPath;
        }
      } finally {
        await page.close();
      }
    }
  }

  const failures = [];
  for (const result of results) {
    if (result.documentHeight > result.viewportHeight) {
      failures.push(
        `${result.route} ${result.viewport}: document scrollHeight ${result.documentHeight} > ${result.viewportHeight}`,
      );
    }
    if (
      result.sidebarTopAfterWindowScroll === null ||
      Math.abs(result.sidebarTopAfterWindowScroll) > 0.5
    ) {
      failures.push(
        `${result.route} ${result.viewport}: sidebar top after window scroll ${result.sidebarTopAfterWindowScroll}`,
      );
    }
    if (
      result.sidebarTopAfterMainScroll === null ||
      Math.abs(result.sidebarTopAfterMainScroll) > 0.5
    ) {
      failures.push(
        `${result.route} ${result.viewport}: sidebar top after main scroll ${result.sidebarTopAfterMainScroll}`,
      );
    }
    if (
      result.standardTitle &&
      (result.h1Left === null || result.h1Top === null)
    ) {
      failures.push(
        `${result.route} ${result.viewport}: standard page h1 was not found`,
      );
    }
  }

  const scrollFailures = results.filter(
    (result) =>
      result.documentHeight > result.viewportHeight ||
      result.sidebarTopAfterWindowScroll === null ||
      result.sidebarTopAfterMainScroll === null ||
      Math.abs(result.sidebarTopAfterWindowScroll) > 0.5 ||
      Math.abs(result.sidebarTopAfterMainScroll) > 0.5,
  );
  if (scrollFailures.length > 0) {
    console.log('Scroll layout diagnostics:');
    console.log(
      JSON.stringify(
        scrollFailures.map((result) => ({
          route: result.route,
          viewport: result.viewport,
          documentHeight: result.documentHeight,
          viewportHeight: result.viewportHeight,
          windowScrollY: result.windowScrollYAfterWindowScroll,
          sidebarTopAfterWindowScroll: result.sidebarTopAfterWindowScroll,
          sidebarTopAfterMainScroll: result.sidebarTopAfterMainScroll,
          layoutMetrics: result.layoutMetrics,
        })),
        null,
        2,
      ),
    );
  }

  const table = layoutViewports.map((viewport) => {
    const viewportLabel = `${viewport.width}x${viewport.height}`;
    const viewportResults = results.filter(
      (result) => result.viewport === viewportLabel,
    );
    const standardTitles = viewportResults.filter(
      (result) => result.standardTitle,
    );
    const xValues = standardTitles.map((result) => result.h1Left);
    const yValues = standardTitles.map((result) => result.h1Top);
    const h1DeltaX =
      xValues.length > 0 ? Math.max(...xValues) - Math.min(...xValues) : 0;
    const h1DeltaY =
      yValues.length > 0 ? Math.max(...yValues) - Math.min(...yValues) : 0;
    const whatsappTop = viewportResults.find(
      (result) => result.route === 'ajustes-whatsapp',
    )?.h1Top;
    const storeTop = viewportResults.find(
      (result) => result.route === 'ajustes-loja',
    )?.h1Top;
    const whatsappLojaDelta =
      whatsappTop === undefined ||
      storeTop === undefined ||
      whatsappTop === null ||
      storeTop === null
        ? null
        : Math.abs(whatsappTop - storeTop);
    const documentFailures = viewportResults.filter(
      (result) => result.documentHeight > result.viewportHeight,
    ).length;
    const sidebarFailures = viewportResults.filter(
      (result) =>
        result.sidebarTopAfterWindowScroll === null ||
        result.sidebarTopAfterMainScroll === null ||
        Math.abs(result.sidebarTopAfterWindowScroll) > 0.5 ||
        Math.abs(result.sidebarTopAfterMainScroll) > 0.5,
    ).length;
    const resultFailures = failures.filter((failure) =>
      failure.includes(` ${viewportLabel}:`),
    ).length;

    if (h1DeltaX > 1 || h1DeltaY > 2) {
      failures.push(
        `${viewportLabel}: standard h1 spread Δx=${h1DeltaX}, Δy=${h1DeltaY}`,
      );
    }
    if (whatsappLojaDelta === null || whatsappLojaDelta > 1) {
      failures.push(
        `${viewportLabel}: WhatsApp/Loja h1 top delta ${whatsappLojaDelta}`,
      );
    }

    return {
      viewport: viewportLabel,
      routes: viewportResults.length,
      documentScroll: `${documentFailures} failures`,
      sidebarTop: `${sidebarFailures} failures`,
      standardH1Delta: `Δx ${h1DeltaX.toFixed(1)} / Δy ${h1DeltaY.toFixed(1)} px`,
      whatsappLojaDelta:
        whatsappLojaDelta === null
          ? 'missing'
          : `${whatsappLojaDelta.toFixed(1)} px`,
      result:
        resultFailures === 0 &&
        h1DeltaX <= 1 &&
        h1DeltaY <= 2 &&
        whatsappLojaDelta !== null &&
        whatsappLojaDelta <= 1
          ? 'PASS'
          : 'FAIL',
    };
  });

  const titleTable = results
    .filter((result) => result.standardTitle)
    .map((result) => ({
      viewport: result.viewport,
      route: result.route,
      h1Left: result.h1Left,
      h1Top: result.h1Top,
    }));

  return { failures, results, table, titleTable };
}

async function checkPublicLogin(browser, baseUrl) {
  const viewport = { width: 1280, height: 600 };
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    viewport,
  });
  const page = await context.newPage();

  try {
    await gotoWithRetry(page, new URL('/login', baseUrl).toString(), baseUrl);
    await waitForVisualReadiness(page);

    return await evaluateAfterNavigation(page, async () => {
      const nextFrame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));
      const main = document.querySelector('main');
      const submit = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Entrar',
      );
      const documentHeight = document.documentElement.scrollHeight;
      const viewportHeight = window.innerHeight;
      const isScrollable = documentHeight > viewportHeight;

      if (isScrollable) {
        window.scrollTo(0, documentHeight);
        await nextFrame();
      }

      const mainRect = main?.getBoundingClientRect();
      const submitRect = submit?.getBoundingClientRect();
      const submitVisible = Boolean(
        submitRect &&
        submitRect.top >= 0 &&
        submitRect.bottom <= viewportHeight,
      );
      const pageFits =
        mainRect !== undefined &&
        mainRect !== null &&
        mainRect.top >= 0 &&
        mainRect.bottom <= viewportHeight;
      const canScroll = window.scrollY > 0;

      return {
        canScroll,
        documentHeight,
        isScrollable,
        pageFits,
        result:
          submitVisible && (isScrollable ? canScroll : pageFits)
            ? 'PASS'
            : 'FAIL',
        submitVisible,
        viewport: `${window.innerWidth}x${viewportHeight}`,
      };
    });
  } finally {
    await page.close();
    await context.close();
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const routeByName = new Map(
    config.routes.map((route) => [route.name, route]),
  );
  if (options.layout && options.routes) {
    throw new Error('--layout cannot be combined with --routes.');
  }
  const routes = options.layout
    ? layoutRoutes
    : options.routes
      ? options.routes.map((name) => {
          const route = routeByName.get(name);
          if (!route) throw new Error(`Unknown route name: ${name}`);
          return route;
        })
      : config.routes;
  const hasAuthenticatedRoute = routes.some((route) => route.auth !== false);
  const email = process.env.UI_EMAIL;
  const password = process.env.UI_PASSWORD;
  if (hasAuthenticatedRoute && (!email || !password)) {
    throw new Error(
      'UI_EMAIL and UI_PASSWORD are required for authenticated routes.',
    );
  }

  const baseUrl = process.env.UI_BASE_URL ?? 'http://localhost:3000';
  const shortSha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: repositoryRoot,
    encoding: 'utf8',
  }).trim();
  const outputDirectory = path.resolve(
    repositoryRoot,
    process.env.UI_OUT ?? path.join('ui-shots', shortSha),
  );
  const beforeDirectory = options.before;
  await mkdir(outputDirectory, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    viewport: viewports[0],
  });
  const written = [];

  try {
    if (options.layout) {
      await login(context, baseUrl, email, password);
      const { failures, results, table, titleTable } =
        await runLayoutInvariants({
          beforeDirectory,
          context,
          baseUrl,
          outputDirectory,
        });
      const loginCheck = await checkPublicLogin(browser, baseUrl);
      console.table(table);
      console.table(titleTable);
      console.table([loginCheck]);
      console.log(
        `Checked ${layoutRoutes.length} routes at ${layoutViewports.length} viewports (${results.length} route/viewport pairs).`,
      );
      const contactScreenshot = results.find(
        (result) => result.screenshot,
      )?.screenshot;
      if (contactScreenshot) {
        console.log(`Contact form bottom screenshot: ${contactScreenshot}`);
      }
      const contactComparison = results.find(
        (result) => result.comparison,
      )?.comparison;
      if (contactComparison) {
        console.log(`Contact form comparison: ${contactComparison}`);
      }
      if (loginCheck.result !== 'PASS') {
        failures.push(
          `public /login at ${loginCheck.viewport}: submit button is clipped or page cannot scroll`,
        );
      }
      if (failures.length > 0) {
        console.error(failures.join('\n'));
        process.exitCode = 1;
      }
      return;
    }

    const unauthenticatedRoutes = routes.filter(
      (route) => route.auth === false,
    );
    for (const viewport of viewports) {
      for (const route of unauthenticatedRoutes) {
        const page = await context.newPage();
        await page.setViewportSize(viewport);
        await openRoute(page, route, baseUrl);

        const filename = `${route.name}-${viewport.width}x${viewport.height}.png`;
        const screenshotPath = path.join(outputDirectory, filename);
        const comparePath = path.join(
          outputDirectory,
          `${route.name}-${viewport.width}x${viewport.height}-compare.png`,
        );
        await page.screenshot({ path: screenshotPath, animations: 'disabled' });
        const designPath = route.design
          ? path.resolve(repositoryRoot, route.design)
          : undefined;
        const beforePath = beforeDirectory
          ? path.join(beforeDirectory, filename)
          : undefined;
        if (beforePath) await access(beforePath);
        await createComparison({
          afterPath: screenshotPath,
          beforePath,
          context,
          designPath,
          outputPath: comparePath,
          viewport,
        });
        written.push({
          compare: comparePath,
          route: route.name,
          screenshot: screenshotPath,
        });
        await page.close();
      }
    }

    const authenticatedRoutes = routes.filter((route) => route.auth !== false);
    if (authenticatedRoutes.length > 0) {
      await login(context, baseUrl, email, password);
    }

    for (const viewport of viewports) {
      for (const route of authenticatedRoutes) {
        const page = await context.newPage();
        await page.setViewportSize(viewport);
        await openRoute(page, route, baseUrl);

        const filename = `${route.name}-${viewport.width}x${viewport.height}.png`;
        const screenshotPath = path.join(outputDirectory, filename);
        const comparePath = path.join(
          outputDirectory,
          `${route.name}-${viewport.width}x${viewport.height}-compare.png`,
        );
        await page.screenshot({ path: screenshotPath, animations: 'disabled' });
        if (route.name === 'dev-ui' && viewport.width === 1440) {
          await expandGalleryForFullPage(page);
          const fullPagePath = path.join(
            outputDirectory,
            'dev-ui-full-1440.png',
          );
          await page.screenshot({
            fullPage: true,
            path: fullPagePath,
            animations: 'disabled',
          });
          written.push({ fullPage: fullPagePath, route: route.name });
        }

        const designPath = route.design
          ? path.resolve(repositoryRoot, route.design)
          : undefined;
        const beforePath = beforeDirectory
          ? path.join(beforeDirectory, filename)
          : undefined;
        if (beforePath) await access(beforePath);
        await createComparison({
          afterPath: screenshotPath,
          beforePath,
          context,
          designPath,
          outputPath: comparePath,
          viewport,
        });
        written.push({
          compare: comparePath,
          route: route.name,
          screenshot: screenshotPath,
        });
        await page.close();
      }
    }
  } finally {
    await context.close();
    await browser.close();
  }

  console.table(written);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
