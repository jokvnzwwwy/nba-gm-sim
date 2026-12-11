import type { AttrKey, EditableKey, Phase, StatKey, TendKey } from '../engine';

export const LABEL: Record<AttrKey | TendKey, string> = {
  layup: '上籃', standing_dunk: '原地灌籃', driving_dunk: '切入灌籃', close_shot: '近距離投籃',
  mid_range: '中距離', three_point: '三分', free_throw: '罰球', post_hook: '低位勾射',
  post_fade: '低位後仰', post_control: '低位技巧', draw_foul: '造犯規', shot_iq: '投籃判斷',
  ball_handle: '控球', speed_with_ball: '持球速度', hands: '手感接球', pass_accuracy: '傳球準度',
  pass_iq: '傳球判斷', vision: '視野', offensive_consistency: '進攻穩定度',
  interior_defense: '內線防守', perimeter_defense: '外線防守', steal: '抄截', block: '阻攻',
  offensive_rebound: '進攻籃板', defensive_rebound: '防守籃板', help_defense_iq: '協防意識',
  pass_perception: '傳球判讀', defensive_consistency: '防守穩定度', speed: '速度', agility: '敏捷',
  strength: '力量', vertical: '彈跳', stamina: '體力', intangibles: '無形價值', hustle: '拚勁',
  durability: '耐久度',
  tend_shot: '出手意願（vs 傳球）', tend_three: '三分傾向', tend_mid: '中距離傾向', tend_drive: '切入傾向',
  tend_post: '背框傾向', tend_pass: '傳球傾向', tend_steal: '抄截傾向', tend_block: '封阻傾向',
};

export const CATEGORIES: Array<{ title: string; keys: Array<AttrKey | TendKey> }> = [
  { title: '內線得分', keys: ['layup', 'standing_dunk', 'driving_dunk', 'close_shot', 'post_hook', 'post_fade', 'post_control', 'draw_foul'] },
  { title: '投射', keys: ['mid_range', 'three_point', 'free_throw', 'shot_iq', 'offensive_consistency'] },
  { title: '控球組織', keys: ['ball_handle', 'speed_with_ball', 'hands', 'pass_accuracy', 'pass_iq', 'vision'] },
  { title: '防守', keys: ['interior_defense', 'perimeter_defense', 'steal', 'block', 'help_defense_iq', 'pass_perception', 'defensive_consistency'] },
  { title: '籃板', keys: ['offensive_rebound', 'defensive_rebound'] },
  { title: '身體', keys: ['speed', 'agility', 'strength', 'vertical', 'stamina', 'durability'] },
  { title: '心理', keys: ['intangibles', 'hustle'] },
  { title: '傾向', keys: ['tend_shot', 'tend_three', 'tend_mid', 'tend_drive', 'tend_post', 'tend_pass', 'tend_steal', 'tend_block'] },
];

export const BASIC_LABEL: Partial<Record<EditableKey, string>> = {
  name: '名字', position: '位置', age: '年齡', height_cm: '身高 (cm)', potential: '潛力',
};

export const PHASE_LABEL: Record<Phase, string> = {
  regular: '例行賽', playin: '附加賽', playoffs: '季後賽', done: '賽季結束',
};

export const STAT_LABEL: Partial<Record<StatKey | 'reb' | 'fgp' | 'tpp' | 'ftp', string>> = {
  pts: '得分', reb: '籃板', ast: '助攻', stl: '抄截', blk: '阻攻', tov: '失誤', min: '分鐘',
  fgp: '命中率', tpp: '三分%', ftp: '罰球%', tpm: '三分命中',
};

export const ROUND_LABEL = ['', '首輪', '分區準決賽', '分區決賽', '總冠軍賽'];
