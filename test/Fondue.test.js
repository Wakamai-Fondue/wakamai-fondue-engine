import { describe, test, expect, it } from "vitest";
import { fromPath } from "../node.js";
import { fromDataBuffer } from "../browser.js";
import { toArrayBuffer } from "./support/utils";
import { glyphsFromCoverage } from "../src/fondue/utils/lookup-utils.js";
import fs from "node:fs";

const readFile = fs.promises.readFile;

const WFTestFont = async () => {
	return await fromPath("./test/fixtures/WFTestFont/WFTestFont.ttf");
};

const AthenaRubyFont = async () => {
	return await fromPath("./test/fixtures/AthenaRuby_b018.ttf");
};

const FrauncesTTFFont = async () => {
	return await fromPath("./test/fixtures/Fraunces/Fraunces-VF.ttf");
};

const SSEmojiFont = async () => {
	return await fromPath("./test/fixtures/ss-emoji/ss-emoji-microsoft.ttf");
};

const OpenSansFont = async () => {
	return await fromPath("./test/fixtures/OpenSans-Bold.ttf");
};

const SourceCodeProOTFFont = async () => {
	return await fromPath("./test/fixtures/SourceCodePro-Regular.otf");
};

const SourceCodeVariableTTFFont = async () => {
	return await fromPath("./test/fixtures/SourceCodeVariable-Roman.ttf");
};

const BreeSerifFont = async () => {
	return await fromPath("./test/fixtures/BreeSerif-Regular.ttf");
};

const AbrilFatFaceFont = async () => {
	return await fromPath("./test/fixtures/AbrilFatface-Regular.ttf");
};

describe("The loaded font", () => {
	test("is loaded succesfully.", async () => {
		const fondue = await fromPath(
			"./test/fixtures/SourceCodeVariable-Roman.ttf"
		);
		expect(fondue._font).toBeDefined();
	});

	test("throws an error when it doesn't exist.", async () => {
		await expect(() => fromPath("./fonts/foo.ttf")).rejects.toThrow(
			"ENOENT: no such file or directory, open './fonts/foo.ttf'"
		);
	});

	test("returns data from the name table.", async () => {
		const fondue = await fromPath(
			"./test/fixtures/SourceCodeVariable-Roman.ttf"
		);
		expect(fondue.name(1)).toContain("Source Code Variable");
	});

	test("returns empty data from an empty name table.", async () => {
		const fondue = await fromPath(
			"./test/fixtures/SourceCodeVariable-Roman.ttf"
		);
		const subfamily = fondue.name("sample");
		expect(subfamily).toContain("");
	});

	test("returns CSS information.", async () => {
		const fondue = await fromPath(
			"./test/fixtures/SourceCodeVariable-Roman.ttf"
		);
		expect(fondue.cssString).toContain(
			"font-weight: var(--source-code-variable-wght);"
		);
	});

	test("returns CSS @font-face information.", async () => {
		const fondue = await fromPath(
			"./test/fixtures/SourceCodeVariable-Roman.ttf"
		);
		expect(fondue.cssString).toContain("font-weight: 200 900;");
	});

	test("without variations should return CSS information.", async () => {
		const fondue = await fromPath(
			"./test/fixtures/SourceCodePro-Regular.otf"
		);
		expect(fondue.cssString).toContain(
			'"case" var(--source-code-pro-case)'
		);
	});

	test("returns CSS for specific features only", async () => {
		const fondue = await SourceCodeProOTFFont();

		// Test one feature
		const cssWithCase = fondue.stylesheet({
			include: { features: ["case"] },
		});
		expect(cssWithCase).toContain("--source-code-pro-case");
		expect(cssWithCase).not.toContain("--source-code-pro-onum");

		// Test multiple features
		const cssWithMultiple = fondue.stylesheet({
			include: { features: ["case", "zero"] },
		});
		expect(cssWithMultiple).toContain("--source-code-pro-case");
		expect(cssWithMultiple).toContain(".source-code-pro-slashed-zero");
		expect(cssWithMultiple).not.toContain("--source-code-pro-onum");
	});

	test("generates @supports not fallback", async () => {
		const fondue = await OpenSansFont();
		const css = fondue.cssString;
		expect(css).toContain("font-variant-numeric: lining-nums;");
		expect(css).toContain(
			"@supports not (font-variant-numeric: lining-nums)"
		);
		expect(css).toContain('font-feature-settings: "lnum" on;');
	});

	test("supports WOFF", async () => {
		const fondue = await fromPath(
			"./test/fixtures/SourceCodePro-Regular.ttf.woff"
		);

		/* Need to access an actual table here, because gzip decoding happens lazily */
		expect(fondue._font.opentype.tables.cmap).toBeDefined();
	});

	test("supports WOFF2", async () => {
		const fondue = await fromPath(
			"./test/fixtures/SourceCodePro-Regular.ttf.woff2"
		);

		expect(fondue).toBeDefined();
	});
});

describe("fromDataBuffer", () => {
	it("loads a font from an ArrayBuffer", async () => {
		const buf = await readFile(
			"./test/fixtures/SourceCodeVariable-Roman.ttf"
		);
		const arrayBuf = toArrayBuffer(buf);

		const fondue = await fromDataBuffer(
			arrayBuf,
			"SourceCodeVariable-Roman.ttf"
		);
		expect(fondue._font).toBeDefined();
		expect(fondue._font.opentype).toBeDefined();
	});
});

describe("CSS generation options", () => {
	test("excludes @font-face", async () => {
		const fondue = await SourceCodeProOTFFont();
		const css = fondue.stylesheet({ include: { fontFace: false } });
		expect(css).not.toContain("@font-face");
		expect(css).not.toContain("font-family:");
	});

	test("excludes features", async () => {
		const fondue = await SourceCodeProOTFFont();
		const css = fondue.stylesheet({ include: { features: false } });
		expect(css).not.toContain("font-feature-settings:");
		expect(css).not.toContain("font-variant");
		expect(css).toContain("@font-face");
	});

	test("excludes variable instances", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		const css = fondue.stylesheet({ include: { variables: false } });
		expect(css).not.toContain("font-variation-settings:");
		expect(css).not.toContain("/* Variable instances */");
	});

	test("excludes unicode-range", async () => {
		const fondue = await SourceCodeProOTFFont();
		const css = fondue.stylesheet({
			include: { fontFaceUnicodeRange: false },
		});
		expect(css).toContain("@font-face");
		expect(css).not.toContain("unicode-range:");
	});

	test("combines multiple options", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		const css = fondue.stylesheet({
			include: {
				fontFace: true,
				fontFaceUnicodeRange: false,
				features: false,
				variables: false,
			},
		});
		expect(css).toContain("@font-face");
		expect(css).not.toContain("unicode-range:");
		expect(css).not.toContain("font-feature-settings:");
		expect(css).not.toContain("font-variation-settings:");
	});

	test("includes font-weight for variable font", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		expect(fondue.cssString).toContain("font-weight: 200 900;");
	});

	test("includes font-weight for non-variable font", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.cssString).toContain("font-weight: 700;");
	});

	test("includes font-stretch for non-variable font", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.cssString).toContain("font-stretch: 100%;");
	});

	test("feature CSS for unknown feature", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.featureCSS("roel", { format: "both" })).toBe(
			'font-feature-settings: "roel" on;'
		);
	});

	test("feature CSS for feature with alternates", async () => {
		const fondue = await AthenaRubyFont();
		expect(fondue.featureCSS("cv01", { format: "both" })).toBe(
			'font-feature-settings: "cv01" 1; /* Use value 1 to 27 for all alternates */'
		);
	});

	test("combined feature with font-variant", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.combinedFeatureCSS(["sups", "zero"])).toBe(
			"font-variant-position: super;\nfont-variant-numeric: slashed-zero;"
		);
	});

	test("combined feature with font-variant and font-feature-settings", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.combinedFeatureCSS(["onum", "ss01"])).toBe(
			'font-variant-numeric: oldstyle-nums;\nfont-feature-settings: "ss01" on;'
		);
	});

	test("combined feature with shared font-variant property", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.combinedFeatureCSS(["onum", "tnum"])).toBe(
			"font-variant-numeric: oldstyle-nums tabular-nums;"
		);
	});

	test("combined feature with same font-variant value", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.combinedFeatureCSS(["liga", "clig"])).toBe(
			"font-variant-ligatures: common-ligatures;"
		);
	});

	test("combined feature with all small caps", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.combinedFeatureCSS(["c2sc", "smcp"])).toBe(
			"font-variant-caps: all-small-caps;"
		);
	});

	test("combined feature with all petite caps", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.combinedFeatureCSS(["pcap", "c2pc", "ss01"])).toBe(
			'font-variant-caps: all-petite-caps;\nfont-feature-settings: "ss01" on;'
		);
	});

	test("combined feature with c2sc only", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.combinedFeatureCSS(["c2sc", "onum"])).toBe(
			'font-variant-numeric: oldstyle-nums;\nfont-feature-settings: "c2sc" on;'
		);
	});
});

describe("outline format", () => {
	test("OTF font", async () => {
		const fondue = await SourceCodeProOTFFont();
		expect(fondue.outlines).toStrictEqual(["OpenType CFF"]);
	});

	test("TTF font", async () => {
		const fondue = await WFTestFont();
		expect(fondue.outlines).toStrictEqual(["TrueType glyf"]);
	});
});

describe("isVariable", () => {
	test("variable font", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		expect(fondue.isVariable).toBe(true);
	});

	test("nonvariable font", async () => {
		const fondue = await WFTestFont();
		expect(fondue.isVariable).toBe(false);
	});
});

describe("isColor", () => {
	test("color font", async () => {
		const fondue = await SSEmojiFont();
		expect(fondue.isColor).toBe(true);
	});

	test("non color font", async () => {
		const fondue = await WFTestFont();
		expect(fondue.isColor).toBe(false);
	});
});

describe("hasColorTable", () => {
	test("color font", async () => {
		const fondue = await SSEmojiFont();
		expect(fondue.colorFormats).toContain("COLR");
	});

	test("non color font", async () => {
		const fondue = await WFTestFont();
		expect(fondue.colorFormats).toStrictEqual([]);
	});
});

describe("hasColorPaletteTable", () => {
	test("CPAL entries", async () => {
		const fondue = await SSEmojiFont();
		expect(fondue.colorPalettes).toEqual([
			{
				name: null,
				colors: [
					"#34343fff",
					"#fcc200ff",
					"#e541414d",
					"#ffffffff",
					"#9f4f00ff",
					"#592700ff",
					"#e54141ff",
					"#69b2ccff",
				],
				cssName: "palette-0",
			},
		]);
	});

	test("non color font", async () => {
		const fondue = await WFTestFont();
		expect(fondue.colorPalettes).toStrictEqual([]);
	});
});

describe("hasAxes", () => {
	test("variable font axes", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		expect(fondue.variable.axes).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					id: "wght",
				}),
			])
		);
	});

	test("variable font instances", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		expect(fondue.variable.instances).toEqual(
			expect.objectContaining({
				ExtraLight: { wght: 200 },
			})
		);
	});

	test("nonvariable font", async () => {
		const fondue = await WFTestFont();
		expect(fondue.variable).toBeUndefined();
	});

	test("has optical size axis", async () => {
		const fondue = await FrauncesTTFFont();
		expect(fondue.hasOpticalSize).toBe(true);
	});

	test("has no optical size axis", async () => {
		const fondue = await WFTestFont();
		expect(fondue.hasOpticalSize).toBe(false);
	});

	test("has default instance", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		expect(fondue.variable.defaultInstance).toEqual("Regular");
	});
});

describe("hasFeatures", () => {
	test("has layout features", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		expect(fondue.features.find((f) => f.tag == "ccmp")).toBeDefined();
	});

	test("has no layout features", async () => {
		const fondue = await WFTestFont();
		expect(fondue.features).toEqual([]);
	});
});

describe("supportedCharacters", () => {
	test("returns characters of best cmap", async () => {
		const fondue = await WFTestFont();
		expect(fondue.supportedCharacters).toEqual(
			expect.arrayContaining(["0041"]) // 0x41 = letter Z
		);
	});

	test("does not return non-unicode char", async () => {
		const fondue = await WFTestFont();
		expect(fondue.supportedCharacters).not.toEqual(
			expect.arrayContaining(["ffff"]) // 0x41 = letter Z
		);
	});
});

describe("supportedLanguages", () => {
	test("returns supported languages", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		expect(fondue.languageSystems).toEqual(
			expect.arrayContaining([
				{ ot: "ATH", html: "ath", name: "Athapascan" },
			])
		);
	});
});

describe("nameTable", () => {
	test("return sample text", async () => {
		const fondue = await WFTestFont();
		expect(fondue.customText).toContain("Wakamai Fondue rules!");
	});
});

test("null bytes are omitted", async () => {
	const fondue = await WFTestFont();

	for (const prop in fondue.summary) {
		const value = fondue.summary[prop];
		const nullBytes = value.split("").filter((c) => c == "\u0000");

		expect(nullBytes.length).toBe(0);
	}
});

describe("Language support", () => {
	test("supports no languages", async () => {
		const fondue = await WFTestFont();
		expect(await fondue.languageSupport()).toStrictEqual([]);
	});

	// This test can't currently work because of a bug in lib-font
	// It's commented out so you know I didn't forgot, and should
	// be restored to working order once lib-font properly reports
	// on supported characters for its test fonts
	test("supports various languages", async () => {
		const fondue = await SourceCodeVariableTTFFont();
		expect(await fondue.languageSupport()).toEqual(
			expect.arrayContaining(["English", "Dutch"])
		);
	});
});

describe("Detect charset support", () => {
	test("Detect latin uppercase letters", async () => {
		const fondue = await WFTestFont();

		expect(fondue.categorisedCharacters).toEqual([
			{
				category: "Letter",
				chars: ["0041"],
				script: "latin",
				subCategory: "Uppercase",
			},
		]);
	});

	test("Detect uncategorised chars", async () => {
		const fondue = await SourceCodeProOTFFont();

		expect(fondue.categorisedCharacters).toEqual(
			expect.arrayContaining([
				{
					category: "Uncategorised",
					chars: [
						"E0A0",
						"E0A1",
						"E0A2",
						"E0B0",
						"E0B1",
						"E0B2",
						"E0B3",
					],
					script: null,
					subCategory: null,
				},
			])
		);
	});
});

describe("Layout features", () => {
	test("returns lookup 1 layout features", async () => {
		const fondue = await SourceCodeProOTFFont();

		expect(
			fondue.featureChars["DFLT"]["dflt"]["onum"]["lookups"][0]
		).toEqual(
			expect.objectContaining({
				type: 1,
				typeName: "Single Substitution",
				lookahead: [],
				backtrack: [],
				input: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
				alternateCount: [],
			})
		);
	});

	test("returns lookup 3 layout features", async () => {
		const fondue = await AthenaRubyFont();

		expect(
			fondue.featureChars["DFLT"]["dflt"]["cv01"]["lookups"][0]
		).toEqual(
			expect.objectContaining({
				type: 3,
				typeName: "Alternate Substitution",
				lookahead: [],
				backtrack: [],
				input: ["Α"], // Note this is U+0391 : GREEK CAPITAL LETTER ALPHA
				alternateCount: [27],
			})
		);
	});

	test("returns lookup 4 layout features", async () => {
		const fondue = await OpenSansFont();

		expect(
			fondue.featureChars["latn"]["dflt"]["liga"]["lookups"][0]
		).toEqual(
			expect.objectContaining({
				type: 4,
				typeName: "Ligature Substitution",
				lookahead: [],
				backtrack: [],
				input: ["ffi", "ffl", "ff", "fi", "fl"],
				alternateCount: [],
			})
		);
	});

	test("returns lookup 6 layout features", async () => {
		const fondue = await AbrilFatFaceFont();

		expect(
			// Yes, four empty spaces (artifact of old font editing software)
			fondue.featureChars["    "]["dflt"]["calt"]["lookups"][0]
		).toEqual({
			alternateCount: [],
			backtrack: [
				["j"],
				["g"],
				["g"],
				[],
				[],
				[],
				[],
				[],
				["ą"],
				["("],
				["["],
				["{"],
			],
			input: [
				["j"],
				["j"],
				["g"],
				["f"],
				["f"],
				["f"],
				["f"],
				["f"],
				["j"],
				["j"],
				["j"],
				["j"],
			],
			lookahead: [
				[],
				[],
				[],
				["b"],
				["h"],
				["k"],
				["l"],
				["t"],
				[],
				[],
				[],
				[],
			],
			type: 6,
			typeName: "Chained Contexts Substitution",
		});
	});

	test("returns lookup 6 unique combinations summary", async () => {
		const fondue = await AbrilFatFaceFont();

		expect(
			// Yes, four empty spaces (artifact of old font editing software)
			fondue.featureChars["    "]["dflt"]["calt"]["summary"][
				"uniqueCombinations"
			]
		).toEqual([
			"(j",
			"[j",
			"fb",
			"fh",
			"fk",
			"fl",
			"ft",
			"gg",
			"gj",
			"jj",
			"{j",
			"ąj",
		]);
	});

	test("returns features that combine with an earlier feature", async () => {
		const fondue = await OpenSansFont();
		const digits = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

		expect(
			fondue.featureChars["DFLT"]["dflt"]["onum"]["combinesWith"]
		).toEqual({ pnum: digits, aalt: digits });
	});

	test("ignores features that combine with a later feature", async () => {
		const fondue = await OpenSansFont();
		const digits = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

		expect(
			fondue.featureChars["DFLT"]["dflt"]["pnum"]["combinesWith"]
		).toEqual({ aalt: digits });
	});

	test("has no GSUB layout features", async () => {
		const fondue = await WFTestFont();

		expect(fondue.featureChars).toEqual({});
	});
});

describe("Hinted fonts", () => {
	test("has hinting", async () => {
		const fondue = await AthenaRubyFont();
		expect(fondue.isHinted).toBe(true);
	});

	test("has no hinting", async () => {
		const fondue = await WFTestFont();
		expect(fondue.isHinted).toBe(false);
	});

	test("does not report false positive for unhinted Google Fonts font", async () => {
		const fondue = await BreeSerifFont();
		expect(fondue.isHinted).toBe(false);
	});
});

describe("Counting", () => {
	test("return number of chars", async () => {
		const fondue = await SourceCodeProOTFFont();
		expect(fondue.charCount).toEqual(1331);
	});

	test("return number of glyphs", async () => {
		const fondue = await SourceCodeProOTFFont();
		expect(fondue.glyphCount).toEqual(1585);
	});
});

describe("OS/2 table", () => {
	test("returns weight class for bold font", async () => {
		const fondue = await OpenSansFont();
		expect(fondue.os2).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					key: "usWeightClass",
					name: "Weight class",
					value: 700,
					description: "Bold",
				}),
			])
		);
	});

	test("returns weight class for regular font", async () => {
		const fondue = await SourceCodeProOTFFont();
		expect(fondue.os2).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					key: "usWeightClass",
					name: "Weight class",
					value: 400,
					description: "Regular",
				}),
			])
		);
	});

	test("returns width class", async () => {
		const fondue = await SourceCodeProOTFFont();
		expect(fondue.os2).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					key: "usWidthClass",
					name: "Width class",
					value: 5,
					description: "Medium",
				}),
			])
		);
	});
});

describe("glyphsFromCoverage", () => {
	test("returns glyphs from a glyph array", () => {
		const coverage = { glyphArray: [5, 3, 9] };
		expect(glyphsFromCoverage(coverage)).toEqual([5, 3, 9]);
	});

	test("returns glyphs from range records", () => {
		const coverage = {
			rangeRecords: [
				{ startGlyphID: 10, endGlyphID: 12 },
				{ startGlyphID: 20, endGlyphID: 20 },
			],
		};
		expect(glyphsFromCoverage(coverage)).toEqual([10, 11, 12, 20]);
	});
});
