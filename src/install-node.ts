import createDebug from 'debug';
import { unpackTar } from 'modern-tar/fs';
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { basename, join } from 'node:path';
import { createWriteStream } from 'node:fs';
import { satisfies } from 'semver';
import { unzip, zipFromFile } from './unzip';

const debug = createDebug('@vercel/fun:install-node');

export function generateNodeTarballUrl(
	version: string,
	platform: NodeJS.Platform = process.platform,
	arch: string = process.arch,
): string {
	if (!version.startsWith('v')) {
		version = `v${version}`;
	}
	let ext: string;
	let plat: string = platform;
	if (platform === 'win32') {
		ext = 'zip';
		plat = 'win';
	} else {
		ext = 'tar.gz';
	}
	const mirror = (
		process.env.ZEIT_FUN_NODE_MIRROR || 'https://nodejs.org/dist'
	).replace(/\/+$/, '');
	return `${mirror}/${version}/node-${version}-${plat}-${arch}.${ext}`;
}

export async function installNode(
	dest: string,
	version: string,
	platform: NodeJS.Platform = process.platform,
	arch: string = process.arch,
): Promise<void> {
	// For Apple M1, use the x64 binaries for v14 or less,
	// since there are no arm64 binaries for these versions
	if (
		platform === 'darwin' &&
		arch === 'arm64' &&
		satisfies(version, '<= 14')
	) {
		arch = 'x64';
	}

	const tarballUrl = generateNodeTarballUrl(version, platform, arch);
	debug('Downloading Node.js %s tarball %o', version, tarballUrl);
	const res = await fetch(tarballUrl);
	if (!res.ok || !res.body) {
		throw new Error(`HTTP request failed: ${res.status}`);
	}
	if (platform === 'win32') {
		// Put it in the `bin` dir for consistency with the tarballs
		const finalDest = join(dest, 'bin');
		const zipName = basename(tarballUrl);
		const zipPath = join(dest, zipName);

		debug('Saving Node.js %s zip file to %o', version, zipPath);
		await pipeline(Readable.fromWeb(res.body), createWriteStream(zipPath));

		debug('Extracting Node.js %s zip file to %o', version, finalDest);
		const zipFile = await zipFromFile(zipPath);
		await unzip(zipFile, finalDest, { strip: 1 });
	} else {
		debug('Extracting Node.js %s tarball to %o', version, dest);
		await pipeline(
			Readable.fromWeb(res.body),
			createGunzip(),
			unpackTar(dest, { strip: 1 }),
		);
	}
}
