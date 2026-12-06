import { describe, expect, it } from 'vitest';
import { parseUserAgent } from './environment.js';

const UA = {
	iphoneSafari:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
	iphoneChrome:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
	macChrome:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
	winEdge:
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
	androidChrome:
		'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
	firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'
};

describe('parseUserAgent', () => {
	it('detects Safari on iPhone as iOS WebKit', () => {
		expect(parseUserAgent(UA.iphoneSafari)).toEqual({
			browser: 'Safari',
			version: '18.1',
			os: 'iOS 18.1',
			iosWebKit: true
		});
	});

	it('detects Chrome on iPhone as Chrome, still iOS WebKit', () => {
		const r = parseUserAgent(UA.iphoneChrome);
		expect(r.browser).toBe('Chrome');
		expect(r.iosWebKit).toBe(true);
	});

	it('detects desktop and Android browsers', () => {
		expect(parseUserAgent(UA.macChrome)).toMatchObject({
			browser: 'Chrome',
			os: 'macOS',
			iosWebKit: false
		});
		expect(parseUserAgent(UA.winEdge)).toMatchObject({ browser: 'Edge', os: 'Windows' });
		expect(parseUserAgent(UA.androidChrome)).toMatchObject({ browser: 'Chrome', os: 'Android 14' });
		expect(parseUserAgent(UA.firefox)).toMatchObject({ browser: 'Firefox', os: 'Linux' });
	});
});
