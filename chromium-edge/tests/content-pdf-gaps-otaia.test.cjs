"use strict";

const path = require("node:path");
process.env.SOAA_EXTENSION_ROOT = path.join(__dirname, "..");
require("../../firefox/tests/content-pdf-gaps-otaia.test.cjs");
