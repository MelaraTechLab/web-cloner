import puppeteer from 'puppeteer';
import fs from 'fs-extra';
import path from 'path';
import axios from 'axios';
import { URL } from 'url';
import { createHash } from 'crypto';
import os from 'os';

class WebCloner {
  constructor(targetUrl, outputDir = null) {
    this.targetUrl = targetUrl;
    this.baseUrl = new URL(targetUrl).origin;
    this.domain = new URL(targetUrl).hostname.replace('www.', '');

    if (!outputDir) {
      const downloadsDir = this.getDownloadsFolder();
      outputDir = path.join(downloadsDir, this.domain);
    }

    this.outputDir = outputDir;
    this.downloadedResources = new Map();
    this.pendingDownloads = new Set();
    this.visitedPages = new Set();
    this.pagesToVisit = new Set([targetUrl]);
    this.pageFiles = new Map();
  }

  getDownloadsFolder() {
    const platform = os.platform();
    const homeDir = os.homedir();

    if (platform === 'darwin') {
      return path.join(homeDir, 'Downloads');
    } else if (platform === 'win32') {
      return path.join(homeDir, 'Downloads');
    } else {
      return path.join(homeDir, 'Downloads');
    }
  }

  async init() {
    await fs.ensureDir(this.outputDir);
    await fs.ensureDir(path.join(this.outputDir, 'assets'));
    await fs.ensureDir(path.join(this.outputDir, 'assets', 'css'));
    await fs.ensureDir(path.join(this.outputDir, 'assets', 'js'));
    await fs.ensureDir(path.join(this.outputDir, 'assets', 'images'));
    await fs.ensureDir(path.join(this.outputDir, 'assets', 'fonts'));
    await fs.ensureDir(path.join(this.outputDir, 'assets', 'videos'));
    await fs.ensureDir(path.join(this.outputDir, 'assets', 'other'));
  }

  getLocalPath(url, type) {
    const hash = createHash('md5').update(url).digest('hex').substring(0, 8);
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    const ext = path.extname(pathname) || this.getExtensionByType(type);
    const filename = `${hash}${ext}`;

    let subdir = 'other';
    if (type === 'stylesheet') subdir = 'css';
    else if (type === 'script') subdir = 'js';
    else if (type === 'image' || ext.match(/\.(jpg|jpeg|png|gif|svg|webp|ico)/i)) subdir = 'images';
    else if (type === 'font' || ext.match(/\.(woff|woff2|ttf|eot|otf)/i)) subdir = 'fonts';
    else if (type === 'media' || ext.match(/\.(mp4|webm|ogg|mp3|wav)/i)) subdir = 'videos';

    return path.join('assets', subdir, filename);
  }

  getExtensionByType(type) {
    const typeMap = {
      'stylesheet': '.css',
      'script': '.js',
      'image': '.jpg',
      'font': '.woff2',
      'media': '.mp4',
      'document': '.html',
      'fetch': '.json',
      'xhr': '.json'
    };
    return typeMap[type] || '';
  }

  async downloadResource(url, localPath) {
    if (this.downloadedResources.has(url)) {
      return this.downloadedResources.get(url);
    }

    if (this.pendingDownloads.has(url)) {
      return new Promise((resolve) => {
        const interval = setInterval(() => {
          if (this.downloadedResources.has(url)) {
            clearInterval(interval);
            resolve(this.downloadedResources.get(url));
          }
        }, 100);
      });
    }

    this.pendingDownloads.add(url);

    try {
      console.log(`Descargando: ${url}`);
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 30000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      const fullPath = path.join(this.outputDir, localPath);
      await fs.ensureDir(path.dirname(fullPath));
      await fs.writeFile(fullPath, response.data);

      this.downloadedResources.set(url, localPath);
      this.pendingDownloads.delete(url);

      console.log(`✓ Guardado: ${localPath}`);
      return localPath;
    } catch (error) {
      console.error(`✗ Error descargando ${url}:`, error.message);
      this.pendingDownloads.delete(url);
      return null;
    }
  }

  getPageFileName(url) {
    const urlObj = new URL(url);
    let pathname = urlObj.pathname;

    if (pathname === '/' || pathname === '') {
      return 'index.html';
    }

    pathname = pathname.replace(/^\/+|\/+$/g, '');
    pathname = pathname.replace(/\//g, '-');

    if (!pathname.endsWith('.html')) {
      pathname += '.html';
    }

    return pathname;
  }

  extractInternalLinks(html, currentUrl) {
    const links = new Set();
    const linkRegex = /<a[^>]+href=["']([^"']+)["']/gi;
    let match;

    while ((match = linkRegex.exec(html)) !== null) {
      try {
        const href = match[1];
        if (href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) {
          continue;
        }

        const absoluteUrl = new URL(href, currentUrl).href.split('#')[0];
        const urlObj = new URL(absoluteUrl);

        if (urlObj.hostname === new URL(this.baseUrl).hostname) {
          links.add(absoluteUrl);
        }
      } catch (e) {
        // URL inválida, ignorar
      }
    }

    return links;
  }

  async clone() {
    console.log(`\n🚀 Iniciando clonación de: ${this.targetUrl}\n`);
    console.log(`📁 Guardando en: ${this.outputDir}\n`);

    await this.init();

    console.log('⏳ Lanzando navegador...\n');

    let browser;
    try {
      browser = await puppeteer.launch({
        headless: false,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu'
        ],
        ignoreHTTPSErrors: true
      });
    } catch (error) {
      console.error('❌ Error lanzando navegador:', error.message);
      console.log('\n💡 Intentando con configuración alternativa...\n');

      browser = await puppeteer.launch({
        headless: 'new',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage'
        ]
      });
    }

    try {
      const page = await browser.newPage();
      await page.setViewport({ width: 1920, height: 1080 });

      const resourcePromises = [];

      page.on('response', async (response) => {
        try {
          const url = response.url();
          const resourceType = response.request().resourceType();

          if (['stylesheet', 'script', 'image', 'font', 'media'].includes(resourceType)) {
            const localPath = this.getLocalPath(url, resourceType);
            const promise = this.downloadResource(url, localPath);
            resourcePromises.push(promise);
          }
        } catch (error) {
          // Ignorar errores de recursos
        }
      });

      let pageCount = 0;

      while (this.pagesToVisit.size > 0) {
        const currentUrl = [...this.pagesToVisit][0];
        this.pagesToVisit.delete(currentUrl);

        if (this.visitedPages.has(currentUrl)) {
          continue;
        }

        this.visitedPages.add(currentUrl);
        pageCount++;

        console.log(`\n[${pageCount}] 📄 Descargando: ${currentUrl}`);

        try {
          await page.goto(currentUrl, {
            waitUntil: 'domcontentloaded',
            timeout: 90000
          });

          await new Promise(resolve => setTimeout(resolve, 3000));

          try {
            await page.evaluate(() => {
              window.scrollTo(0, document.body.scrollHeight);
            });
            await new Promise(resolve => setTimeout(resolve, 2000));
          } catch (e) {
            console.log(`   ⚠️ No se pudo hacer scroll: ${e.message}`);
          }

          let html = await page.content();

          const fileName = this.getPageFileName(currentUrl);
          this.pageFiles.set(currentUrl, fileName);

          const filePath = path.join(this.outputDir, fileName);
          await fs.writeFile(filePath, html);

          console.log(`   ✓ Guardado como: ${fileName}`);

          const newLinks = this.extractInternalLinks(html, currentUrl);
          for (const link of newLinks) {
            if (!this.visitedPages.has(link) && !this.pagesToVisit.has(link)) {
              this.pagesToVisit.add(link);
            }
          }

          console.log(`   📋 Páginas por visitar: ${this.pagesToVisit.size}`);

        } catch (error) {
          console.error(`   ✗ Error: ${error.message}`);
          console.log(`   ⏭️  Continuando con la siguiente página...`);
        }
      }

      console.log('\n⏳ Esperando descargas de recursos...\n');
      await Promise.all(resourcePromises);

      console.log('\n🔄 Convirtiendo URLs a rutas locales...\n');
      await this.convertAllUrls();

      console.log('\n✅ Clonación completada!\n');
      console.log(`📁 Archivos guardados en: ${this.outputDir}`);
      console.log(`📄 Páginas descargadas: ${this.visitedPages.size}`);
      console.log(`📊 Recursos descargados: ${this.downloadedResources.size}\n`);

      this.printStats();

    } catch (error) {
      console.error('Error durante la clonación:', error);
    } finally {
      await browser.close();
    }
  }

  async convertAllUrls() {
    for (const [pageUrl, fileName] of this.pageFiles) {
      const filePath = path.join(this.outputDir, fileName);
      let html = await fs.readFile(filePath, 'utf-8');

      for (const [originalUrl, localPath] of this.downloadedResources) {
        const regex = new RegExp(originalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
        html = html.replace(regex, localPath);
      }

      for (const [internalUrl, internalFile] of this.pageFiles) {
        const regex = new RegExp(internalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
        html = html.replace(regex, internalFile);
      }

      html = html.replace(new RegExp(this.baseUrl, 'g'), '.');

      await fs.writeFile(filePath, html);
    }
  }

  printStats() {
    const stats = {
      css: 0,
      js: 0,
      images: 0,
      fonts: 0,
      videos: 0,
      other: 0
    };

    for (const [, localPath] of this.downloadedResources) {
      if (localPath.includes('/css/')) stats.css++;
      else if (localPath.includes('/js/')) stats.js++;
      else if (localPath.includes('/images/')) stats.images++;
      else if (localPath.includes('/fonts/')) stats.fonts++;
      else if (localPath.includes('/videos/')) stats.videos++;
      else stats.other++;
    }

    console.log('Desglose de recursos:');
    console.log(`  CSS: ${stats.css}`);
    console.log(`  JavaScript: ${stats.js}`);
    console.log(`  Imágenes: ${stats.images}`);
    console.log(`  Fonts: ${stats.fonts}`);
    console.log(`  Videos: ${stats.videos}`);
    console.log(`  Otros: ${stats.other}\n`);
  }

}

const url = process.argv[2];

if (!url) {
  console.log('\n===========================================');
  console.log('   🌐 WEB CLONER - Clonador de Sitios Web');
  console.log('===========================================\n');
  console.log('❌ Error: Debes proporcionar una URL\n');
  console.log('Uso:');
  console.log('  node clone.js https://www.ejemplo.com\n');
  console.log('Ejemplos:');
  console.log('  node clone.js https://www.toca.social/');
  console.log('  node clone.js https://www.apple.com/');
  console.log('  npm run clone https://www.google.com/\n');
  process.exit(1);
}

console.log('\n===========================================');
console.log('   🌐 WEB CLONER - Clonador de Sitios Web');
console.log('===========================================\n');

const cloner = new WebCloner(url);
cloner.clone().catch(console.error);
