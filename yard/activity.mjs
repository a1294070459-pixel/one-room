export const actions = Object.freeze({
  stand:'站定', idle:'发呆', walk:'散步', sit:'读书', water:'浇水',
  lie:'躺下', sleep:'睡觉', happy:'开心', tired:'打哈欠', wave:'挥手'
})
export function activityFor(name) {
  if (!Object.hasOwn(actions, name)) throw new Error('未知动作')
  return {name, label:actions[name]}
}

