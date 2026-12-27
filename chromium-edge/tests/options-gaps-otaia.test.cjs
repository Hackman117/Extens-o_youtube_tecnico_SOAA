"use strict";

const path = require("node:path");
process.env.SOAA_EXTENSION_ROOT = path.join(__dirname, "..");
require("../../firefox/tests/options-gaps-otaia.test.cjs");
