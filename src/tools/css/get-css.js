import slugify from "./slugify.js";
import featureMapping from "../features/layout-features.js";
import CssJson from "./css-json.js";

const unnamedFontName = "UNNAMED FONT";

const DEFAULT_SKIP_AXES = [
	// I planned to skip `opsz` because we should leave it to the
	// browser. But once we generate CSS by also looking at the
	// `STAT` table, we can do a smarter exclude. So we don't skip
	// `opsz` for now but leave the "skip axes" functionality in
	// "opsz", // We want to leave that to the browser
];

const DEFAULT_USE_NATIVE_CSS = [
	"wght", // We use `font-weight` instead
	"wdth", // We use `font-stretch` instead
];

// Get custom property name with optional namespace
const getCustomPropertyName = (namespace, id) =>
	namespace ? `${namespace}-${id}` : id;

// Join parts and wrap at maxLength
const lineWrap = (
	parts,
	{ maxLength = 100, indent = 8, lineStart = "" } = {}
) => {
	const joiner = ", ";
	const indentStr = " ".repeat(indent);
	let result = "";
	let lineLength = lineStart.length;

	parts.forEach((part, index) => {
		const isFirst = index === 0;
		const addition = isFirst ? part : joiner + part;

		if (!isFirst && lineLength + addition.length > maxLength) {
			result += joiner + "\n" + indentStr + part;
			lineLength = indent + part.length;
		} else {
			result += addition;
			lineLength += addition.length;
		}
	});

	return result;
};

// Get indexed version, e.g. ss03 → ss##
const getFeatureIndex = (feature) => {
	return feature.replace(/^(ss|cv).*?$/, "$1##");
};

const getSafeName = (name) => {
	if (typeof name === "string" && name.length > 0) {
		return name;
	} else {
		return unnamedFontName;
	}
};

// Get max alternate count for type 3 lookups
const getMaxAlternates = (featureChars) => {
	const type3Lookup = featureChars?.lookups?.find(
		(lookup) => lookup.type === 3
	);
	if (!type3Lookup?.alternateCount?.length) {
		return 0;
	}
	return Math.max(...type3Lookup.alternateCount);
};

// Get CSS for a single feature
const getFeatureCSS = (featureTag, options = {}) => {
	const {
		value = 1,
		format = "auto",
		comments = false,
		maxAlternates = 0,
	} = options;

	const featureIndex = getFeatureIndex(featureTag);
	const featureData = featureMapping.find((f) => f.tag === featureIndex);

	const css = featureData?.css || {};

	let result = "";

	// Font variant
	if (
		css.variant &&
		(format === "variant" || format === "auto" || format === "both")
	) {
		result = `${css.variant};`;
	}

	// Font feature settings
	if (
		format === "feature-settings" ||
		(format === "auto" && !css.variant) ||
		format === "both"
	) {
		let state = value === 0 ? "off" : value === 1 ? "on" : value;
		let alternatesComment = "";
		if (maxAlternates > 1) {
			state = value;
			alternatesComment = ` /* Use value 1 to ${maxAlternates} for all alternates */`;
		}
		const ffsValue = `font-feature-settings: "${featureTag}" ${state};${alternatesComment}`;

		if (format === "both" && css.variant && result) {
			const comment = `/* for older browsers, optionally add: */\n`;
			result = `${result}\n${comment}@supports not (${css.variant}) {\n  ${ffsValue}\n}`;
		} else if (format === "both" && result) {
			result = `${result}\n${ffsValue}`;
		} else {
			result = ffsValue;
		}
	}

	// Comments
	if (comments && featureData?.comment) {
		result = `/* ${featureData.comment} */\n${result}`;
	}

	return result;
};

// Font variants that must be combined
const multiFeatureVariants = [
	{ tags: ["smcp", "c2sc"], variant: "font-variant-caps: all-small-caps" },
	{ tags: ["pcap", "c2pc"], variant: "font-variant-caps: all-petite-caps" },
];

// Get CSS for features that work together
const getCombinedFeatureCSS = (featureTags) => {
	const variantValues = {};
	const featureSettings = [];
	let remainingTags = featureTags;

	const addVariant = (variant) => {
		const [property, value] = variant.split(": ");
		if (!variantValues[property]) {
			variantValues[property] = new Set();
		}
		variantValues[property].add(value);
	};

	multiFeatureVariants.forEach(({ tags, variant }) => {
		if (tags.every((tag) => remainingTags.includes(tag))) {
			addVariant(variant);
			remainingTags = remainingTags.filter((tag) => !tags.includes(tag));
		}
	});

	remainingTags.forEach((featureTag) => {
		const featureIndex = getFeatureIndex(featureTag);
		const featureData = featureMapping.find((f) => f.tag === featureIndex);
		const variant = featureData?.css.variant;
		if (variant) {
			addVariant(variant);
		} else {
			featureSettings.push(`"${featureTag}" on`);
		}
	});

	const lines = Object.entries(variantValues).map(
		([property, values]) => `${property}: ${[...values].join(" ")};`
	);

	if (featureSettings.length) {
		lines.push(`font-feature-settings: ${featureSettings.join(", ")};`);
	}

	return lines.join("\n");
};

// Return CSS with custom CSS properties
const getWakamaiFondueCSS = (
	feature,
	namespace,
	featureName,
	includeFallback = true
) => {
	const featureIndex = getFeatureIndex(feature);
	const featureData = featureMapping.find((f) => f.tag === featureIndex);

	// If not `font-variant-*` for this, skip
	if (!featureData || !featureData.css.variant) {
		return "";
	}

	const featureShortcut = getCustomPropertyName(namespace, featureName);
	const variantCSS = getFeatureCSS(feature, { format: "variant" });
	const state = "on";
	const ffsValue = `font-feature-settings: "${feature}" ${state};`;

	const fallback = includeFallback
		? `

/* for older browsers, optionally add: */
@supports not (${featureData.css.variant}) {
    .${featureShortcut} {
        ${ffsValue}
    }
}`
		: "";

	return `.${featureShortcut} {
    ${variantCSS}
}${fallback}`;
};

const getAvailableFeatures = (font) => {
	const extraFeatures = new Set();
	const tables = ["GSUB", "GPOS"];
	for (const tab of tables) {
		if (font.get(tab)) {
			const records = font._raw(tab).featureList.featureRecords;
			for (const record of records) {
				extraFeatures.add(record.featureTag);
			}
		}
	}
	return [...extraFeatures];
};

// Get CSS for variabe axis
const getVariableCSS = (font, namespace, skipAxes = [], useNativeCSS = []) => {
	const fvar = font.get("fvar");
	if (!fvar || !fvar.axes || fvar.axes.length === 0) {
		return "";
	}

	const axes = fvar.axes.filter((axis) => !skipAxes.includes(axis.id));
	if (axes.length === 0) {
		return "";
	}

	const instances = fvar.instances || {};

	// Build :root with custom properties for each axis
	const rootRules = axes.map((axis) => {
		const propName = getCustomPropertyName(namespace, axis.id);
		return `    --${propName}: ${axis.default};`;
	});

	// Build instance classes
	const instanceClasses = [];
	const instanceDeclarations = [];

	for (const instanceName in instances) {
		const className = getCustomPropertyName(
			namespace,
			slugify(instanceName)
		);
		instanceClasses.push(`.${className}`);

		const axisUpdates = axes.map((axis) => {
			const propName = getCustomPropertyName(namespace, axis.id);
			const value = instances[instanceName][axis.id];
			return `    --${propName}: ${value};`;
		});

		instanceDeclarations.push(`.${className} {
${axisUpdates.join("\n")}
}`);
	}

	const variationSettingsParts = axes
		.filter((axis) => !useNativeCSS.includes(axis.id))
		.map((axis) => {
			const propName = getCustomPropertyName(namespace, axis.id);
			return `"${axis.id}" var(--${propName})`;
		});

	const standardAxisProperties = [];
	if (useNativeCSS.includes("wght") && axes.some((a) => a.id === "wght")) {
		const propName = getCustomPropertyName(namespace, "wght");
		standardAxisProperties.push(`    font-weight: var(--${propName});`);
	}
	if (useNativeCSS.includes("wdth") && axes.some((a) => a.id === "wdth")) {
		const propName = getCustomPropertyName(namespace, "wdth");
		standardAxisProperties.push(
			`    font-stretch: calc(var(--${propName}) * 1%);`
		);
	}

	let result = `/**
 * Variable axes
 */

/* Initial values for the variable axes */
:root {
${rootRules.join("\n")}
}

/* Classes to apply the variable instances */
${instanceDeclarations.join("\n\n")}`;

	if (instanceClasses.length > 0) {
		const classesFormatted = lineWrap(instanceClasses, { indent: 0 });
		const cssProperties = [...standardAxisProperties];

		if (variationSettingsParts.length > 0) {
			const variationSettingsFormatted = lineWrap(
				variationSettingsParts,
				{
					lineStart: "    font-variation-settings: ",
				}
			);
			cssProperties.push(
				`    font-variation-settings: ${variationSettingsFormatted};`
			);
		}

		result += `

/* Apply the variable axes set by the classes */
${classesFormatted} {
${cssProperties.join("\n")}
}`;
	}

	return result;
};

// Get palette name, using the font's name if available, otherwise a numbered fallback
const getPaletteName = (palette, index, namespace) => {
	return getCustomPropertyName(
		namespace,
		palette.cssName || `palette-${index}`
	);
};

// Get CSS for color palettes
const getPalettesCSS = (fondue, namespace, fontFamily) => {
	const palettes = fondue.colorPalettes;
	if (!palettes || palettes.length <= 1) {
		return "";
	}

	const fontName = fontFamily || getSafeName(fondue.summary["Font name"]);
	const lines = [];

	lines.push(`/**`);
	lines.push(` * Color palettes`);
	lines.push(` */`);
	lines.push(``);

	// First all @font-palette-values definitions...
	for (let i = 1; i < palettes.length; i++) {
		const paletteName = getPaletteName(palettes[i], i, namespace);
		lines.push(`@font-palette-values --${paletteName} {`);
		lines.push(`    font-family: "${fontName}";`);
		lines.push(`    base-palette: ${i};`);

		if (i === 1) {
			lines.push(`    /**`);
			lines.push(`     * Use this to override colors of a palette:`);
			lines.push(`     * override-colors:`);
			lines.push(`     *     0         /* Index of the color */`);
			lines.push(`     *     #ff0000;  /* New color value */`);
			lines.push(`     */`);
		}

		lines.push(`}`);
		if (i < palettes.length - 1) {
			lines.push(``);
		}
	}

	lines.push(``);

	// ...then all classes to apply them
	for (let i = 1; i < palettes.length; i++) {
		const paletteName = getPaletteName(palettes[i], i, namespace);
		lines.push(`.${paletteName} {`);
		lines.push(`    font-palette: --${paletteName};`);
		lines.push(`}`);
		if (i < palettes.length - 1) {
			lines.push(``);
		}
	}

	return lines.join("\n");
};

// Get CSS for layout features
const getFeaturesCSS = (fondue, namespace, opts) => {
	const features = getAvailableFeatures(fondue);
	if (!features.length) {
		return "";
	}

	// Filter features if specific ones are requested
	const featuresToInclude = Array.isArray(opts.include.features)
		? features.filter((f) => opts.include.features.includes(f))
		: features;

	const rootRules = [];
	const featureClasses = [];
	const featureDecParts = [];
	const cssVarDecs = [];

	// Cache featureChars to avoid expensive lookups in the loop
	const allFeatureChars = fondue.defaultFeatureChars;

	for (const feature of featuresToInclude) {
		const fontFeature = fondue.features.find((f) => f.tag === feature);
		const defaultState = fontFeature?.state;
		const isOnByDefault = defaultState !== "off";

		if (isOnByDefault && !opts.include.includeDefaultOnFeatures) {
			continue;
		}

		let featureName = fontFeature
			? slugify(fontFeature.uiName || fontFeature.name)
			: feature;

		const numberMatch = feature.match(/^(ss|cv)(\d+)$/);
		if (numberMatch && fontFeature && !fontFeature.uiName) {
			const number = parseInt(numberMatch[2], 10);
			featureName = `${featureName}-${number}`;
		}

		const featureShortcut = getCustomPropertyName(namespace, featureName);
		const customPropertyName = getCustomPropertyName(namespace, feature);

		const wakamaiFondueCSS = opts.include.fontFeatureSettingsOnly
			? ""
			: getWakamaiFondueCSS(
					feature,
					namespace,
					featureName,
					opts.include.fontFeatureFallback
				);
		if (wakamaiFondueCSS) {
			cssVarDecs.push(wakamaiFondueCSS);
		} else {
			const rootValue = isOnByDefault ? "on" : "off";
			rootRules.push(`    --${customPropertyName}: ${rootValue};`);
			featureClasses.push(`.${featureShortcut}`);
			featureDecParts.push(`"${feature}" var(--${customPropertyName})`);

			let featureValue;
			let featureComment = "";

			if (isOnByDefault) {
				featureValue = "off";
				featureComment = " /* Note! This turns the feature off! */";
			} else {
				// Check for type 3 lookups (alternate substitution)
				featureValue = "on";
				const maxAlternates = getMaxAlternates(
					allFeatureChars[feature]
				);
				if (maxAlternates > 1) {
					featureValue = "1";
					featureComment = ` /* Use value 1 to ${maxAlternates} for all alternates */`;
				}
			}

			cssVarDecs.push(`.${featureShortcut} {
    --${customPropertyName}: ${featureValue};${featureComment}
}`);
		}
	}

	if (rootRules.length === 0) {
		return "";
	}

	const featureDecFormatted = lineWrap(featureDecParts, {
		lineStart: "    font-feature-settings: ",
	});

	return `/**
 * OpenType Layout Features
 */

/* Initial values for the layout features */
:root {
${rootRules.join("\n")}
}

/* Classes to apply the layout features */
${cssVarDecs.join("\n\n")}

/* Apply the layout features set by the classes */
${lineWrap(featureClasses, { indent: 0 })} {
    font-feature-settings: ${featureDecFormatted};
}`;
};

const getFontFace = (font, opts) => {
	const parts = [];

	parts.push(`    font-family: "${getSafeName(font.summary["Font name"])}";`);
	parts.push(`    src: url("${font.summary["Filename"]}");`);

	// Add font-weight and font-stretch
	if (font.isVariable) {
		const weight = font.variable.axes.find((o) => o.id === "wght");
		if (weight) {
			parts.push(`    font-weight: ${weight.min} ${weight.max};`);
		}

		const width = font.variable.axes.find((o) => o.id === "wdth");
		if (width) {
			parts.push(`    font-stretch: ${width.min}% ${width.max}%;`);
		}
	} else {
		// For non-variable fonts, use OS/2 table values
		const weightClass = font.os2.find((o) => o.key === "usWeightClass");
		if (weightClass) {
			parts.push(`    font-weight: ${weightClass.value};`);
		}

		const widthClass = font.os2.find((o) => o.key === "usWidthClass");
		if (widthClass) {
			// Map usWidthClass (1-9) to font-stretch percentage
			const widthMap = {
				1: 50,
				2: 62.5,
				3: 75,
				4: 87.5,
				5: 100,
				6: 112.5,
				7: 125,
				8: 150,
				9: 200,
			};
			const stretchValue = widthMap[widthClass.value];
			if (stretchValue) {
				parts.push(`    font-stretch: ${stretchValue}%;`);
			}
		}
	}

	// Add Unicode range
	if (opts.include.fontFaceUnicodeRange) {
		const lineStart = "    unicode-range: ";
		const ranges = font.unicodeRange.map((c) => `U+${c}`);
		const formatted = lineWrap(ranges, { lineStart });
		parts.push(`${lineStart}${formatted};`);
	}

	return `@font-face {
${parts.join("\n")}
}`;
};

const getStylesheet = (fondue, options = {}) => {
	// Merge user options with defaults
	const opts = {
		include: {
			fontFace: true,
			fontFaceUnicodeRange: true,
			fontFeatureFallback: true,
			fontFeatureSettingsOnly: false,
			features: true,
			includeDefaultOnFeatures: false,
			variables: true,
			palettes: true,
			...(options.include || {}),
		},
		skipAxes: options.skipAxes || DEFAULT_SKIP_AXES,
		useNativeCSS: options.useNativeCSS || DEFAULT_USE_NATIVE_CSS,
		fontFamily: options.fontFamily || null,
	};

	const realName = getSafeName(fondue.summary["Font name"]);

	// Optional "namespace" to make claases and custom properties unique
	const namespace =
		options.namespace !== undefined ? options.namespace : slugify(realName);

	const sections = [];
	const stylesheetIntro = `/**
 * CSS for ${realName}
 *
 * Generated by Wakamai Fondue - https://wakamaifondue.com
 * by Roel Nieskens/PixelAmbacht - https://pixelambacht.nl
 */`;

	sections.push(stylesheetIntro);

	if (opts.include.fontFace) {
		sections.push(getFontFace(fondue, opts));
	}

	if (opts.include.features) {
		const featureCss = getFeaturesCSS(fondue, namespace, opts);
		if (featureCss !== "") {
			sections.push(featureCss);
		}
	}

	if (opts.include.variables) {
		const varcss = getVariableCSS(
			fondue,
			namespace,
			opts.skipAxes,
			opts.useNativeCSS
		);
		if (varcss !== "") {
			sections.push(varcss);
		}
	}

	if (opts.include.palettes) {
		const paletteCss = getPalettesCSS(fondue, namespace, opts.fontFamily);
		if (paletteCss !== "") {
			sections.push(paletteCss);
		}
	}

	return sections.join("\n\n") + "\n";
};

const getCSSAsJSON = (font) => {
	return new CssJson().toJSON(getStylesheet(font).replace(/[\n\s]+/g, " "));
};

export default getStylesheet;
export { getFeatureCSS, getCombinedFeatureCSS, getMaxAlternates, getCSSAsJSON };
