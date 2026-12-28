import { readFileSync, writeFileSync, existsSync, copyFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { findReleaseProblem, readRepository, runQualityChecks } from './release-checks.mjs';
import { readNotes, releaseNotesPath, stampNotes, writeNotes } from './release-notes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

const packagePaths = [
  resolve(rootDir, 'package.json'),
  resolve(rootDir, 'apps/desktop/package.json'),
  resolve(rootDir, 'apps/server/package.json'),
  resolve(rootDir, 'packages/shared/package.json'),
];

const rootPkg = JSON.parse(readFileSync(packagePaths[0], 'utf-8'));
const currentVersion = rootPkg.version || '0.1.0';

const args = process.argv.slice(2);
const isCloud = args.includes('--cloud');
const bumpType = args.find((a) => !a.startsWith('--')) || 'patch';

function getNextVersion(version, type) {
  const parts = version.split('.').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    throw new Error(`Geçersiz semver formatı: ${version}`);
  }
  let [major, minor, patch] = parts;
  if (type === 'major') {
    major++;
    minor = 0;
    patch = 0;
  } else if (type === 'minor') {
    minor++;
    patch = 0;
  } else if (type === 'patch') {
    patch++;
  } else if (/^\d+\.\d+\.\d+$/.test(type)) {
    return type;
  } else {
    throw new Error(
      `Bilinmeyen sürüm artırma tipi: ${type}. (patch, minor, major veya x.y.z verin)`,
    );
  }
  return `${major}.${minor}.${patch}`;
}

const nextVersion = getNextVersion(currentVersion, bumpType);
const nextTag = `v${nextVersion}`;

console.log('\n======================================================');
console.log(`🚀 Echo Otomatik Sürüm Yayınlayıcı`);
console.log(`📌 Mevcut Sürüm: v${currentVersion}`);
console.log(`✨ Yeni Sürüm:   ${nextTag}`);
console.log('======================================================\n');

// Nothing is changed before these pass
const problem = findReleaseProblem(readRepository(rootDir));
if (problem) {
  console.error(`❌ Yayın durduruldu. ${problem}`);
  process.exit(1);
}
const stampedNotes = stampNotes(readNotes(rootDir), nextVersion);
if (!stampedNotes) {
  console.error(
    '❌ Yayın durduruldu. "Neler yeni" notu yok: apps/desktop/src/renderer/src/releaseNotes.json dosyasına "next" sürümüyle yaz.',
  );
  process.exit(1);
}
try {
  runQualityChecks(rootDir);
} catch {
  console.error('\n❌ Yayın durduruldu: kontroller geçmedi.');
  process.exit(1);
}

// 1. Update package.json files
for (const p of packagePaths) {
  const content = JSON.parse(readFileSync(p, 'utf-8'));
  content.version = nextVersion;
  writeFileSync(p, JSON.stringify(content, null, 2) + '\n', 'utf-8');
  console.log(`✓ Güncellendi: ${p.replace(rootDir, '')}`);
}

writeNotes(rootDir, stampedNotes);

// 2. Extract GitHub Token from Windows Git Credential Manager
function getGitHubToken() {
  try {
    const out = execSync('git credential fill', {
      input: 'protocol=https\nhost=github.com\n\n',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).toString();
    const match = out.match(/password=(.+)/);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

const ghToken = process.env.GH_TOKEN || getGitHubToken();

let buildDuration = '0';
if (!isCloud) {
  // 3. Compile EchoUpdater (Windows only)
  if (process.platform === 'win32') {
    console.log('\n[1/4] 🔨 EchoUpdater (C# .NET) Bağımsız Güncelleyici Derleniyor...');
    try {
      execSync(
        'dotnet publish apps/updater/EchoUpdater.csproj -c Release -r win-x64 --no-self-contained -o apps/updater/bin/Release/publish',
        {
          cwd: rootDir,
          stdio: 'inherit',
        },
      );
      execSync('pnpm build:keys', { cwd: rootDir, stdio: 'inherit' });
      console.log('✓ EchoUpdater ve EchoKeys başarıyla derlendi!\n');
    } catch (err) {
      console.error('\n❌ EchoUpdater / EchoKeys derleme hatası:', err.message);
      process.exit(1);
    }
  } else {
    console.log(
      '\n[1/4] 🐧 Linux / macOS ortamı tespit edildi: Windows EchoUpdater derlemesi atlandı.\n',
    );
  }

  // 4. Local Fast Build for Echo
  console.log('[2/4] 🔨 Masaüstü Kurulum Paketi Yerelde Hızlıca Derleniyor...');
  const startTime = Date.now();
  const buildCmd =
    process.platform === 'win32'
      ? 'pnpm --filter @echo/desktop run build:exe'
      : 'pnpm --filter @echo/desktop run build:linux';
  try {
    execSync(buildCmd, {
      cwd: rootDir,
      stdio: 'inherit',
      env: { ...process.env, GH_TOKEN: ghToken || undefined },
    });
  } catch (err) {
    console.error('\n❌ Derleme hatası:', err.message);
    process.exit(1);
  }
  buildDuration = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`✓ Derleme tamamlandı (${buildDuration} saniye)!\n`);
} else {
  console.log('\n☁️  Bulut Modu (--cloud): Yerel derleme atlandı, GitHub Actions derleyecek.\n');
}

// 5. Git Commit & Tag
console.log('[3/4] 📦 Git Commit ve Tag Hazırlanıyor...');
function runCmd(cmd, env = {}) {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd: rootDir, stdio: 'inherit', env: { ...process.env, ...env } });
}

try {
  runCmd(`git add ${[...packagePaths, releaseNotesPath(rootDir)].map((p) => `"${p}"`).join(' ')}`);
  runCmd(`git commit -m "chore: release ${nextTag}"`);
  runCmd(`git tag ${nextTag}`);
  runCmd(`git push origin main ${nextTag}`);
} catch (err) {
  console.error('\n❌ Git işlemi hatası:', err.message);
  process.exit(1);
}

if (!isCloud) {
  // 6. Direct Upload to GitHub Releases
  console.log('\n[4/4] 🚀 GitHub Releases Sayfasına Doğrudan Yükleniyor...');
  const distDir = resolve(rootDir, 'apps/desktop/dist');
  const exeSpaced = resolve(distDir, `Echo Setup ${nextVersion}.exe`);
  const blockmapSpaced = resolve(distDir, `Echo Setup ${nextVersion}.exe.blockmap`);
  const exeHyphen = resolve(distDir, `Echo-Setup-${nextVersion}.exe`);
  const blockmapHyphen = resolve(distDir, `Echo-Setup-${nextVersion}.exe.blockmap`);
  const latestYml = resolve(distDir, 'latest.yml');
  const latestLinuxYml = resolve(distDir, 'latest-linux.yml');
  // Delta installer files for differential updates
  const deltaSpaced = resolve(distDir, `Echo Setup ${nextVersion}.exe.delta`);
  const deltaHyphen = resolve(distDir, `Echo-Setup-${nextVersion}.exe.delta`);

  // Ensure hyphenated copies exist for electron-updater latest.yml compatibility
  try {
    if (existsSync(exeSpaced) && !existsSync(exeHyphen)) {
      copyFileSync(exeSpaced, exeHyphen);
    }
    if (existsSync(blockmapSpaced) && !existsSync(blockmapHyphen)) {
      copyFileSync(blockmapSpaced, blockmapHyphen);
    }
    if (existsSync(deltaSpaced) && !existsSync(deltaHyphen)) {
      copyFileSync(deltaSpaced, deltaHyphen);
    }
  } catch (copyErr) {
    console.warn('[Uyarı] Dosya kopyalama uyarısı:', copyErr.message);
  }

  // Scan dist folder for all distribution assets (both Windows and Linux packages)
  const candidateFiles = new Set([
    exeSpaced,
    exeHyphen,
    blockmapSpaced,
    blockmapHyphen,
    deltaSpaced,
    deltaHyphen,
    latestYml,
    latestLinuxYml,
  ]);

  if (existsSync(distDir)) {
    try {
      const files = readdirSync(distDir);
      for (const file of files) {
        if (
          file.endsWith('.AppImage') ||
          file.endsWith('.deb') ||
          file.endsWith('.tar.gz') ||
          file.endsWith('.zip') ||
          file.startsWith('latest')
        ) {
          candidateFiles.add(resolve(distDir, file));
        }
      }
    } catch (scanErr) {
      console.warn('[Uyarı] Dist dizini tarama uyarısı:', scanErr.message);
    }
  }

  if (ghToken) {
    const filesToUpload = Array.from(candidateFiles)
      .filter((f) => existsSync(f))
      .map((f) => `"${f}"`)
      .join(' ');

    try {
      console.log(`> gh release create ${nextTag} (hızlı doğrudan yükleme)`);
      execSync(
        `gh release create ${nextTag} ${filesToUpload} --title "${nextTag}" --notes "Echo ${nextTag} sürümü (Otomatik Hızlı Dağıtım)"`,
        {
          cwd: rootDir,
          stdio: 'inherit',
          env: { ...process.env, GH_TOKEN: ghToken },
        },
      );
      console.log(`✓ GitHub Release başarıyla oluşturuldu ve tüm dosyalar yüklendi!`);
    } catch (err) {
      console.warn(
        `[Bilgi] 'gh release create' mevcut veya uyarı verdi, upload deneniyor:`,
        err.message,
      );
      try {
        execSync(`gh release upload ${nextTag} ${filesToUpload} --clobber`, {
          cwd: rootDir,
          stdio: 'inherit',
          env: { ...process.env, GH_TOKEN: ghToken },
        });
        console.log(`✓ Dosyalar mevcut Release'e başarıyla yüklendi!`);
      } catch (uploadErr) {
        console.warn(`[Bilgi] Doğrudan yükleme atlandı:`, uploadErr.message);
      }
    }
  } else {
    console.log('[Bilgi] GitHub token bulunamadı; derleme GitHub Actions üzerinden tamamlanacak.');
  }

  // 5. Notify live Echo server so open desktop apps immediately check for the new release
  function getReleaseNotifySecret() {
    if (process.env.RELEASE_NOTIFY_SECRET) {
      return process.env.RELEASE_NOTIFY_SECRET.trim();
    }
    const devVarsPath = resolve(rootDir, 'apps/server/.dev.vars');
    if (existsSync(devVarsPath)) {
      try {
        const content = readFileSync(devVarsPath, 'utf-8');
        const match = content.match(/^RELEASE_NOTIFY_SECRET\s*=\s*(.+)$/m);
        if (match) {
          return match[1].trim().replace(/^["']|["']$/g, '');
        }
      } catch {
        // Ignore
      }
    }
    return null;
  }

  const notifySecret = getReleaseNotifySecret();
  const announceUrl =
    process.env.ECHO_SERVER_URL || 'https://echo-server.erdemyuksel04.workers.dev';
  if (notifySecret) {
    try {
      console.log(`\n[5/5] 📢 Açık Echo istemcilerine anlık güncelleme bildirimi gönderiliyor...`);
      const res = await globalThis.fetch(`${announceUrl}/api/admin/announce-update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${notifySecret}`,
        },
        body: JSON.stringify({ version: nextVersion }),
      });
      if (res.ok) {
        const info = await res.json();
        console.log(
          `✓ Güncelleme bildirimi iletildi (${info.socketsNotified ?? 0} açık pencere, ${info.usersChecked ?? 0} aktif kullanıcı).`,
        );
      } else {
        console.warn(`[Uyarı] Sunucu bildirim yanıtı: HTTP ${res.status}`);
      }
    } catch (notifyErr) {
      console.warn(`[Uyarı] Canlı güncelleme bildirimi gönderilemedi:`, notifyErr.message);
    }
  } else {
    console.log(
      '[Bilgi] RELEASE_NOTIFY_SECRET tanımlı değil; açık istemciler yeni sürümü ancak yeniden bağlanınca veya açılışta görür.',
    );
  }

  console.log('\n======================================================');
  console.log(`🎉 Tebrikler! ${nextTag} artık YAYINDA!`);
  console.log(`⚡ Toplam Süre: ~${buildDuration} saniye (GitHub Actions beklenmedi!)`);
  console.log(`🔄 Uygulamayı açtığınızda güncelleme otomatik yüklenecektir.`);
  console.log('======================================================\n');
} else {
  console.log('\n======================================================');
  console.log(`🎉 Tebrikler! ${nextTag} GitHub'a pushlandı!`);
  console.log(`🤖 GitHub Actions arka planda Windows runner üzerinde derleyecek.`);
  console.log('======================================================\n');
}
