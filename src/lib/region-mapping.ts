// 地图地区 ID 映射（中国省份 / 世界国家）
// 数据与 china-map.tsx / world-map.tsx 使用的映射保持一致，供地图组件与打卡列表共用。

// 省份代码到数据库 ID 的映射（备份数据源格式）
export const provinceCodeToId: Record<string, number> = {
  '110000': 100, '120000': 101, '310000': 108, '500000': 121,
  '130000': 102, '140000': 103, '150000': 104,
  '210000': 105, '220000': 106, '230000': 107,
  '320000': 109, '330000': 110, '340000': 111, '350000': 112, '360000': 113, '370000': 114,
  '410000': 115, '420000': 116, '430000': 117,
  '440000': 118, '450000': 119, '460000': 120,
  '510000': 122, '520000': 123, '530000': 124, '540000': 125,
  '610000': 126, '620000': 127, '630000': 128, '640000': 129, '650000': 130,
  '710000': 131, '810000': 132, '820000': 133,
};

// 省份名称到数据库 ID 的映射（主数据源格式）
// 数据库中的省份 ID 从 100 开始
export const provinceNameToId: Record<string, number> = {
  // 直辖市
  '北京': 100,
  '北京市': 100,
  '天津': 101,
  '天津市': 101,
  '上海': 108,
  '上海市': 108,
  '重庆': 121,
  '重庆市': 121,

  // 华北地区
  '河北': 102,
  '河北省': 102,
  '山西': 103,
  '山西省': 103,
  '内蒙古': 104,
  '内蒙古自治区': 104,

  // 东北地区
  '辽宁': 105,
  '辽宁省': 105,
  '吉林': 106,
  '吉林省': 106,
  '黑龙江': 107,
  '黑龙江省': 107,

  // 华东地区
  '江苏': 109,
  '江苏省': 109,
  '浙江': 110,
  '浙江省': 110,
  '安徽': 111,
  '安徽省': 111,
  '福建': 112,
  '福建省': 112,
  '江西': 113,
  '江西省': 113,
  '山东': 114,
  '山东省': 114,

  // 华中地区
  '河南': 115,
  '河南省': 115,
  '湖北': 116,
  '湖北省': 116,
  '湖南': 117,
  '湖南省': 117,

  // 华南地区
  '广东': 118,
  '广东省': 118,
  '广西': 119,
  '广西壮族自治区': 119,
  '海南': 120,
  '海南省': 120,

  // 西南地区
  '四川': 122,
  '四川省': 122,
  '贵州': 123,
  '贵州省': 123,
  '云南': 124,
  '云南省': 124,
  '西藏': 125,
  '西藏自治区': 125,

  // 西北地区
  '陕西': 126,
  '陕西省': 126,
  '甘肃': 127,
  '甘肃省': 127,
  '青海': 128,
  '青海省': 128,
  '宁夏': 129,
  '宁夏回族自治区': 129,
  '新疆': 130,
  '新疆维吾尔自治区': 130,
  '新疆维吾尔族自治区': 130,

  // 港澳台
  '台湾': 131,
  '台湾省': 131,
  '香港': 132,
  '香港特别行政区': 132,
  '澳门': 133,
  '澳门特别行政区': 133,
};

// 英文国家名到中文的映射
export const englishToChinese: Record<string, string> = {
  // 欧洲
  'Germany': '德国', 'France': '法国', 'Italy': '意大利', 'Switzerland': '瑞士',
  'Austria': '奥地利', 'United Kingdom': '英国', 'UK': '英国', 'England': '英格兰',
  'Scotland': '苏格兰', 'Spain': '西班牙', 'Portugal': '葡萄牙', 'Netherlands': '荷兰',
  'Belgium': '比利时', 'Greece': '希腊', 'Sweden': '瑞典', 'Norway': '挪威',
  'Denmark': '丹麦', 'Finland': '芬兰', 'Ireland': '爱尔兰', 'Poland': '波兰',
  'Czech Republic': '捷克', 'Czechia': '捷克', 'Hungary': '匈牙利', 'Iceland': '冰岛',
  'Russia': '俄罗斯', 'Turkey': '土耳其', 'Ukraine': '乌克兰', 'Croatia': '克罗地亚',
  'Romania': '罗马尼亚', 'Bulgaria': '保加利亚', 'Serbia': '塞尔维亚', 'Slovakia': '斯洛伐克',
  'Slovenia': '斯洛文尼亚', 'Luxembourg': '卢森堡', 'Malta': '马耳他', 'Cyprus': '塞浦路斯',
  'Estonia': '爱沙尼亚', 'Latvia': '拉脱维亚', 'Lithuania': '立陶宛', 'Monaco': '摩纳哥',
  'Vatican': '梵蒂冈', 'Vatican City': '梵蒂冈', 'San Marino': '圣马力诺', 'Liechtenstein': '列支敦士登',
  'Andorra': '安道尔', 'North Macedonia': '北马其顿', 'Albania': '阿尔巴尼亚', 'Montenegro': '黑山',
  'Bosnia and Herz.': '波黑', 'Bosnia and Herzegovina': '波黑', 'Moldova': '摩尔多瓦',
  'Belarus': '白俄罗斯', 'Georgia': '格鲁吉亚', 'Armenia': '亚美尼亚', 'Azerbaijan': '阿塞拜疆',
  'Kazakhstan': '哈萨克斯坦',

  // 亚洲
  'Japan': '日本', 'South Korea': '韩国', 'Korea': '韩国', 'Republic of Korea': '韩国',
  'North Korea': '朝鲜', 'Thailand': '泰国', 'Singapore': '新加坡', 'Malaysia': '马来西亚',
  'Indonesia': '印度尼西亚', 'Philippines': '菲律宾', 'Vietnam': '越南', 'Cambodia': '柬埔寨',
  'Myanmar': '缅甸', 'Laos': '老挝', 'India': '印度', 'Nepal': '尼泊尔', 'Bhutan': '不丹',
  'Sri Lanka': '斯里兰卡', 'Bangladesh': '孟加拉国', 'Pakistan': '巴基斯坦', 'Afghanistan': '阿富汗',
  'Iran': '伊朗', 'Iraq': '伊拉克', 'Syria': '叙利亚', 'Jordan': '约旦', 'Lebanon': '黎巴嫩',
  'Israel': '以色列', 'Palestine': '巴勒斯坦', 'Saudi Arabia': '沙特阿拉伯',
  'United Arab Emirates': '阿联酋', 'UAE': '阿联酋', 'Qatar': '卡塔尔', 'Kuwait': '科威特',
  'Bahrain': '巴林', 'Oman': '阿曼', 'Yemen': '也门', 'Mongolia': '蒙古', 'Brunei': '文莱',
  'Timor-Leste': '东帝汶', 'Maldives': '马尔代夫', 'Uzbekistan': '乌兹别克斯坦',
  'Turkmenistan': '土库曼斯坦', 'Tajikistan': '塔吉克斯坦', 'Kyrgyzstan': '吉尔吉斯斯坦',
  'China': '中国', 'Taiwan': '台湾',

  // 北美洲
  'United States': '美国', 'USA': '美国', 'United States of America': '美国',
  'Canada': '加拿大', 'Mexico': '墨西哥', 'Cuba': '古巴', 'Jamaica': '牙买加',
  'Bahamas': '巴哈马', 'Dominican Rep.': '多米尼加', 'Dominican Republic': '多米尼加',
  'Haiti': '海地', 'Puerto Rico': '波多黎各', 'Guatemala': '危地马拉', 'Belize': '伯利兹',
  'Honduras': '洪都拉斯', 'El Salvador': '萨尔瓦多', 'Nicaragua': '尼加拉瓜',
  'Costa Rica': '哥斯达黎加', 'Panama': '巴拿马', 'Trinidad and Tobago': '特立尼达和多巴哥',
  'Barbados': '巴巴多斯', 'Greenland': '格陵兰',

  // 大洋洲
  'Australia': '澳大利亚', 'New Zealand': '新西兰', 'Fiji': '斐济',
  'Papua New Guinea': '巴布亚新几内亚', 'Solomon Is.': '所罗门群岛', 'Solomon Islands': '所罗门群岛',
  'Vanuatu': '瓦努阿图', 'Samoa': '萨摩亚', 'Tonga': '汤加', 'Micronesia': '密克罗尼西亚',
  'Kiribati': '基里巴斯', 'Marshall Islands': '马绍尔群岛', 'Palau': '帕劳', 'Nauru': '瑙鲁',
  'Tuvalu': '图瓦卢',

  // 南美洲
  'Brazil': '巴西', 'Argentina': '阿根廷', 'Chile': '智利', 'Colombia': '哥伦比亚',
  'Peru': '秘鲁', 'Venezuela': '委内瑞拉', 'Ecuador': '厄瓜多尔', 'Bolivia': '玻利维亚',
  'Paraguay': '巴拉圭', 'Uruguay': '乌拉圭', 'Guyana': '圭亚那', 'Suriname': '苏里南',
  'French Guiana': '法属圭亚那',

  // 非洲
  'South Africa': '南非', 'Egypt': '埃及', 'Morocco': '摩洛哥', 'Kenya': '肯尼亚',
  'Tanzania': '坦桑尼亚', 'Ethiopia': '埃塞俄比亚', 'Nigeria': '尼日利亚', 'Ghana': '加纳',
  'Senegal': '塞内加尔', 'Tunisia': '突尼斯', 'Algeria': '阿尔及利亚', 'Libya': '利比亚',
  'Sudan': '苏丹', 'Uganda': '乌干达', 'Rwanda': '卢旺达', 'Zimbabwe': '津巴布韦',
  'Zambia': '赞比亚', 'Botswana': '博茨瓦纳', 'Namibia': '纳米比亚', 'Mozambique': '莫桑比克',
  'Madagascar': '马达加斯加', 'Mauritius': '毛里求斯', 'Seychelles': '塞舌尔',
  'Cameroon': '喀麦隆', 'Côte d\'Ivoire': '科特迪瓦', 'Ivory Coast': '科特迪瓦',
  'Congo': '刚果', 'Dem. Rep. Congo': '刚果民主共和国', 'Democratic Republic of the Congo': '刚果民主共和国',
  'Angola': '安哥拉', 'Mali': '马里', 'Niger': '尼日尔', 'Chad': '乍得', 'Somalia': '索马里',
  'Eritrea': '厄立特里亚', 'Djibouti': '吉布提',
};

// 国家名称到数据库 ID 的映射
export const countryNameToId: Record<string, number> = {
  // 欧洲 (大洲ID: 8)
  'Germany': 800, '德国': 800,
  'France': 801, '法国': 801,
  'Italy': 802, '意大利': 802,
  'Switzerland': 803, '瑞士': 803,
  'Austria': 804, '奥地利': 804,
  'United Kingdom': 805, '英国': 805, 'UK': 805,
  'England': 805, '英格兰': 805,
  'Scotland': 805, '苏格兰': 805,
  'Spain': 806, '西班牙': 806,
  'Portugal': 807, '葡萄牙': 807,
  'Netherlands': 808, '荷兰': 808,
  'Belgium': 809, '比利时': 809,
  'Greece': 810, '希腊': 810,
  'Sweden': 811, '瑞典': 811,
  'Norway': 812, '挪威': 812,
  'Denmark': 813, '丹麦': 813,
  'Finland': 814, '芬兰': 814,
  'Ireland': 815, '爱尔兰': 815,
  'Poland': 816, '波兰': 816,
  'Czech Republic': 817, '捷克': 817, 'Czechia': 817,
  'Hungary': 818, '匈牙利': 818,
  'Iceland': 819, '冰岛': 819,
  'Russia': 820, '俄罗斯': 820,
  'Turkey': 821, '土耳其': 821,
  'Ukraine': 822, '乌克兰': 822,
  'Croatia': 823, '克罗地亚': 823,
  'Romania': 824, '罗马尼亚': 824,
  'Bulgaria': 825, '保加利亚': 825,
  'Serbia': 826, '塞尔维亚': 826,
  'Slovakia': 827, '斯洛伐克': 827,
  'Slovenia': 828, '斯洛文尼亚': 828,
  'Luxembourg': 829, '卢森堡': 829,
  'Malta': 830, '马耳他': 830,
  'Cyprus': 831, '塞浦路斯': 831,
  'Estonia': 832, '爱沙尼亚': 832,
  'Latvia': 833, '拉脱维亚': 833,
  'Lithuania': 834, '立陶宛': 834,
  'Monaco': 835, '摩纳哥': 835,
  'Vatican': 836, '梵蒂冈': 836, 'Vatican City': 836,
  'San Marino': 837, '圣马力诺': 837,
  'Liechtenstein': 838, '列支敦士登': 838,
  'Andorra': 839, '安道尔': 839,
  'North Macedonia': 840, '北马其顿': 840,
  'Albania': 841, '阿尔巴尼亚': 841,
  'Montenegro': 842, '黑山': 842,
  'Bosnia and Herz.': 843, '波黑': 843, 'Bosnia and Herzegovina': 843,
  'Moldova': 844, '摩尔多瓦': 844,
  'Belarus': 845, '白俄罗斯': 845,
  'Georgia': 846, '格鲁吉亚': 846,
  'Armenia': 847, '亚美尼亚': 847,
  'Azerbaijan': 848, '阿塞拜疆': 848,
  'Kazakhstan': 849, '哈萨克斯坦': 849,

  // 亚洲 (大洲ID: 9)
  'Japan': 900, '日本': 900,
  'South Korea': 901, '韩国': 901, 'Korea': 901, 'Republic of Korea': 901,
  'North Korea': 941, '朝鲜': 941, // 数据库中暂无，预留ID
  'Thailand': 902, '泰国': 902,
  'Singapore': 903, '新加坡': 903,
  'Malaysia': 905, '马来西亚': 905,
  'Indonesia': 906, '印度尼西亚': 906,
  'Philippines': 907, '菲律宾': 907,
  'Vietnam': 908, '越南': 908,
  'Cambodia': 909, '柬埔寨': 909,
  'Myanmar': 910, '缅甸': 910,
  'Laos': 911, '老挝': 911,
  'India': 912, '印度': 912,
  'Nepal': 913, '尼泊尔': 913,
  'Bhutan': 914, '不丹': 914,
  'Sri Lanka': 915, '斯里兰卡': 915,
  'Bangladesh': 916, '孟加拉国': 916,
  'Pakistan': 917, '巴基斯坦': 917,
  'Afghanistan': 918, '阿富汗': 918,
  'Iran': 919, '伊朗': 919,
  'Iraq': 920, '伊拉克': 920,
  'Syria': 921, '叙利亚': 921,
  'Jordan': 922, '约旦': 922,
  'Lebanon': 923, '黎巴嫩': 923,
  'Israel': 924, '以色列': 924,
  'Palestine': 925, '巴勒斯坦': 925,
  'Saudi Arabia': 926, '沙特阿拉伯': 926,
  'United Arab Emirates': 927, '阿联酋': 927, 'UAE': 927,
  'Qatar': 928, '卡塔尔': 928,
  'Kuwait': 929, '科威特': 929,
  'Bahrain': 930, '巴林': 930,
  'Oman': 931, '阿曼': 931,
  'Yemen': 932, '也门': 932,
  'Mongolia': 933, '蒙古': 933,
  'Brunei': 934, '文莱': 934,
  'Timor-Leste': 935, '东帝汶': 935,
  'Maldives': 936, '马尔代夫': 936,
  'Uzbekistan': 937, '乌兹别克斯坦': 937,
  'Turkmenistan': 938, '土库曼斯坦': 938,
  'Tajikistan': 939, '塔吉克斯坦': 939,
  'Kyrgyzstan': 940, '吉尔吉斯斯坦': 940,
  'China': 100, '中国': 100,

  // 北美洲 (大洲ID: 10)
  'United States': 1000, '美国': 1000, 'USA': 1000, 'United States of America': 1000,
  'Canada': 1001, '加拿大': 1001,
  'Mexico': 1002, '墨西哥': 1002,
  'Cuba': 1003, '古巴': 1003,
  'Jamaica': 1004, '牙买加': 1004,
  'Bahamas': 1005, '巴哈马': 1005,
  'Dominican Rep.': 1006, '多米尼加': 1006, 'Dominican Republic': 1006,
  'Haiti': 1007, '海地': 1007,
  'Puerto Rico': 1008, '波多黎各': 1008,
  'Guatemala': 1009, '危地马拉': 1009,
  'Belize': 1010, '伯利兹': 1010,
  'Honduras': 1011, '洪都拉斯': 1011,
  'El Salvador': 1012, '萨尔瓦多': 1012,
  'Nicaragua': 1013, '尼加拉瓜': 1013,
  'Costa Rica': 1014, '哥斯达黎加': 1014,
  'Panama': 1015, '巴拿马': 1015,
  'Trinidad and Tobago': 1016, '特立尼达和多巴哥': 1016,
  'Barbados': 1017, '巴巴多斯': 1017,
  'Greenland': 1018, '格陵兰': 1018,

  // 大洋洲 (大洲ID: 11)
  'Australia': 1100, '澳大利亚': 1100,
  'New Zealand': 1101, '新西兰': 1101,
  'Fiji': 1102, '斐济': 1102,
  'Papua New Guinea': 1103, '巴布亚新几内亚': 1103,
  'Solomon Is.': 1104, '所罗门群岛': 1104, 'Solomon Islands': 1104,
  'Vanuatu': 1105, '瓦努阿图': 1105,
  'Samoa': 1106, '萨摩亚': 1106,
  'Tonga': 1107, '汤加': 1107,
  'Micronesia': 1108, '密克罗尼西亚': 1108,
  'Kiribati': 1109, '基里巴斯': 1109,
  'Marshall Islands': 1110, '马绍尔群岛': 1110,
  'Palau': 1111, '帕劳': 1111,
  'Nauru': 1112, '瑙鲁': 1112,
  'Tuvalu': 1113, '图瓦卢': 1113,

  // 南美洲 (预留大洲ID: 12)
  'Brazil': 1200, '巴西': 1200,
  'Argentina': 1201, '阿根廷': 1201,
  'Chile': 1202, '智利': 1202,
  'Colombia': 1203, '哥伦比亚': 1203,
  'Peru': 1204, '秘鲁': 1204,
  'Venezuela': 1205, '委内瑞拉': 1205,
  'Ecuador': 1206, '厄瓜多尔': 1206,
  'Bolivia': 1207, '玻利维亚': 1207,
  'Paraguay': 1208, '巴拉圭': 1208,
  'Uruguay': 1209, '乌拉圭': 1209,
  'Guyana': 1210, '圭亚那': 1210,
  'Suriname': 1211, '苏里南': 1211,
  'French Guiana': 1212, '法属圭亚那': 1212,

  // 非洲 (预留大洲ID: 13)
  'South Africa': 1300, '南非': 1300,
  'Egypt': 1301, '埃及': 1301,
  'Morocco': 1302, '摩洛哥': 1302,
  'Kenya': 1303, '肯尼亚': 1303,
  'Tanzania': 1304, '坦桑尼亚': 1304,
  'Ethiopia': 1305, '埃塞俄比亚': 1305,
  'Nigeria': 1306, '尼日利亚': 1306,
  'Ghana': 1307, '加纳': 1307,
  'Senegal': 1308, '塞内加尔': 1308,
  'Tunisia': 1309, '突尼斯': 1309,
  'Algeria': 1310, '阿尔及利亚': 1310,
  'Libya': 1311, '利比亚': 1311,
  'Sudan': 1312, '苏丹': 1312,
  'Uganda': 1313, '乌干达': 1313,
  'Rwanda': 1314, '卢旺达': 1314,
  'Zimbabwe': 1315, '津巴布韦': 1315,
  'Zambia': 1316, '赞比亚': 1316,
  'Botswana': 1317, '博茨瓦纳': 1317,
  'Namibia': 1318, '纳米比亚': 1318,
  'Mozambique': 1319, '莫桑比克': 1319,
  'Madagascar': 1320, '马达加斯加': 1320,
  'Mauritius': 1321, '毛里求斯': 1321,
  'Seychelles': 1322, '塞舌尔': 1322,
  'Cameroon': 1323, '喀麦隆': 1323,
  'Côte d\'Ivoire': 1324, '科特迪瓦': 1324, 'Ivory Coast': 1324,
  'Congo': 1325, '刚果': 1325,
  'Dem. Rep. Congo': 1326, '刚果民主共和国': 1326, 'Democratic Republic of the Congo': 1326,
  'Angola': 1327, '安哥拉': 1327,
  'Mali': 1328, '马里': 1328,
  'Niger': 1329, '尼日尔': 1329,
  'Chad': 1330, '乍得': 1330,
  'Somalia': 1331, '索马里': 1331,
  'Eritrea': 1332, '厄立特里亚': 1332,
  'Djibouti': 1333, '吉布提': 1333,
};

// ID → 中文简称（优先省份简称，其次国家中文名）
export const regionNames: Record<number, string> = (() => {
  const names: Record<number, string> = {};
  for (const [name, id] of Object.entries(provinceNameToId)) {
    if (!names[id]) names[id] = name;
  }
  for (const [name, id] of Object.entries(countryNameToId)) {
    if (/[\u4e00-\u9fa5]/.test(name) && !names[id]) names[id] = name;
  }
  return names;
})();

export function isChinaRegionId(id: number): boolean {
  return id >= 100 && id < 800;
}

export function isWorldRegionId(id: number): boolean {
  return id >= 800;
}

export function regionDisplayName(id: number): string {
  return regionNames[id] || String(id);
}

// 拆分 "广东,香港" / "四川 · 丹巴" 这类多地点文本
export function splitPlaceTokens(location?: string): string[] {
  if (!location) return [];
  return location
    .split(/[,，、/／·]/)
    .map(token => token.trim())
    .filter(Boolean);
}

// 单个地名 → 地区 ID（先查中国省份，再查国家映射）
export function resolveRegionIds(name: string): number[] {
  const key = name.trim();
  if (!key) return [];

  const chinaId = provinceNameToId[key];
  if (chinaId) return [chinaId];

  const countryId = countryNameToId[key];
  if (countryId) return [countryId];

  const chineseName = englishToChinese[key];
  const mapped = chineseName ? countryNameToId[chineseName] : undefined;
  return mapped ? [mapped] : [];
}
