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

function parseArguments(args) {
  const options = { before: undefined, routes: undefined };
  const normalizedArgs = args[0] === '--' ? args.slice(1) : args;

  for (let index = 0; index < normalizedArgs.length; index += 1) {
    const argument = normalizedArgs[index];
    if (argument === '--routes') {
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

async function waitForVisualReadiness(page) {
  await page.waitForLoadState('networkidle');
  await Promise.race([
    page
      .locator('[data-slot="whatsapp-banner"]')
      .waitFor({ state: 'attached', timeout: 1500 })
      .catch(() => undefined),
    page.waitForTimeout(1500),
  ]);
  await page.evaluate(() => document.fonts.ready.then(() => true));
}

async function hideNextDevIndicator(page) {
  await page.addStyleTag({
    content: 'nextjs-portal { display: none !important; }',
  });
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
  await page.goto(new URL(route.route, baseUrl).toString(), {
    waitUntil: 'networkidle',
  });
  await hideNextDevIndicator(page);
  await resolveDynamicRoute(page, route);
  await hideNextDevIndicator(page);
  await waitForVisualReadiness(page);
}

async function login(context, baseUrl, email, password) {
  const page = await context.newPage();
  await page.setViewportSize(viewports[0]);
  await page.goto(new URL('/login', baseUrl).toString(), {
    waitUntil: 'networkidle',
  });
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

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const routeByName = new Map(
    config.routes.map((route) => [route.name, route]),
  );
  const routes = options.routes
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
