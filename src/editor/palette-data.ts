/* The colours the palette offers. The designer picks and Open Color are the reference
 * implementation's lists, in its order; codes are the deck's own form, six upper-case hex digits. */

/** The designer picks: a name and five colours, in the order main, support, accent, background, text. */
export const DESIGNER_PICKS: readonly { readonly name: string; readonly colors: readonly string[] }[] = [
	{ name: "商務藍金", colors: ["1F3A5F", "3E6DA3", "C9A227", "F5F7FA", "1A1A1A"] },
	{ name: "莫蘭迪", colors: ["8E9AAF", "CBC0D3", "EFD3D7", "FBF6F4", "4A4A4A"] },
	{ name: "森林綠", colors: ["1B4332", "2D6A4F", "95D5B2", "F1FAEE", "1B1B1B"] },
	{ name: "珊瑚暖陽", colors: ["E76F51", "F4A261", "E9C46A", "FDF6EC", "264653"] },
	{ name: "靛藍科技", colors: ["22223B", "4A4E69", "9A8C98", "F2E9E4", "22223B"] },
	{ name: "海洋", colors: ["05668D", "028090", "00A896", "F0F3BD", "02343F"] },
	{ name: "極簡黑白", colors: ["111111", "444444", "E63946", "FFFFFF", "111111"] },
	{ name: "紫調優雅", colors: ["3D315B", "6247AA", "B79CED", "F6F4FB", "2B2140"] },
];

/** Open Color: 13 hues of 10 steps from light to dark. */
export const OPEN_COLOR: readonly (readonly string[])[] = [
	["F8F9FA", "F1F3F5", "E9ECEF", "DEE2E6", "CED4DA", "ADB5BD", "868E96", "495057", "343A40", "212529"],
	["FFF5F5", "FFE3E3", "FFC9C9", "FFA8A8", "FF8787", "FF6B6B", "FA5252", "F03E3E", "E03131", "C92A2A"],
	["FFF0F6", "FFDEEB", "FCC2D7", "FAA2C1", "F783AC", "F06595", "E64980", "D6336C", "C2255C", "A61E4D"],
	["F8F0FC", "F3D9FA", "EEBEFA", "E599F7", "DA77F2", "CC5DE8", "BE4BDB", "AE3EC9", "9C36B5", "862E9C"],
	["F3F0FF", "E5DBFF", "D0BFFF", "B197FC", "9775FA", "845EF7", "7950F2", "7048E8", "6741D9", "5F3DC4"],
	["EDF2FF", "DBE4FF", "BAC8FF", "91A7FF", "748FFC", "5C7CFA", "4C6EF5", "4263EB", "3B5BDB", "364FC7"],
	["E7F5FF", "D0EBFF", "A5D8FF", "74C0FC", "4DABF7", "339AF0", "228BE6", "1C7ED6", "1971C2", "1864AB"],
	["E3FAFC", "C5F6FA", "99E9F2", "66D9E8", "3BC9DB", "22B8CF", "15AABF", "1098AD", "0C8599", "0B7285"],
	["E6FCF5", "C3FAE8", "96F2D7", "63E6BE", "38D9A9", "20C997", "12B886", "0CA678", "099268", "087F5B"],
	["EBFBEE", "D3F9D8", "B2F2BB", "8CE99A", "69DB7C", "51CF66", "40C057", "37B24D", "2F9E44", "2B8A3E"],
	["F4FCE3", "E9FAC8", "D8F5A2", "C0EB75", "A9E34B", "94D82D", "82C91E", "74B816", "66A80F", "5C940D"],
	["FFF9DB", "FFF3BF", "FFEC99", "FFE066", "FFD43B", "FCC419", "FAB005", "F59F00", "F08C00", "E67700"],
	["FFF4E6", "FFE8CC", "FFD8A8", "FFC078", "FFA94D", "FF922B", "FD7E14", "F76707", "E8590C", "D9480F"],
];
