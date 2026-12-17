'use strict';
const path = require('node:path');
const pkg = require('../../package.json');
const root = path.resolve(__dirname, '../..');
const output = path.resolve(process.env.TONFELD_PAIR_OUT || path.join(root, 'dist'));
const pair = {
    PLAYER: {name: pkg.build.productName, id: pkg.build.appId},
    Browser: {name: 'TONFELD Browser', id: 'com.antonbiletskiy.tonfeld.browser.recovery'}
};
module.exports = {root, pkg, pair, output, folder: path.join(output, 'mac-arm64'),
    base: path.join(output, 'TONFELD-' + pkg.version + '-mac')};
