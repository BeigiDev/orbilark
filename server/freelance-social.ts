import { compile } from 'html-to-text'
import { isRow, str, type Row } from './boards.ts'
import { getJSON } from './http.ts'
import type { RawJob, Source } from './types.ts'

const days30 = 30 * 86400000
const plain = compile({
  wordwrap: false,
  limits: { maxDepth: 20, maxChildNodes: 2000 },
  selectors: [
    { selector: 'a', options: { ignoreHref: true } },
    { selector: 'img', format: 'skip' },
  ],
})
const nodes = {
  outsourcing: 'Outsourcing',
  remote: 'Remote projects',
  jobs: 'Project contracts',
}

// V2EX publishes a mixed feed of buyers, available contractors and discussion.
// Require both a project and an explicit contact invitation in the original post.
const offer = /接单|接外包|承接|求职|找工作|找兼职|可接活|求单|自荐|求项目|服务商自|找客户|找外包/
const hiring = /招[人聘募个一兼远]|寻[找一求]|需要|需求|找[个人]|项目外包|外包私活|兼职项目/
const project = /项目外包|外包私活|项目制|按项目|项目计价|按里程碑|外包需求|兼职项目|按工时|付费开发/
const skip =
  /已找[到好]|已满|已招|已结束|已关闭|已解决|已截止|暂不招|无偿|公益|零预算|免费开发|手机农场|号池|刷单|群发|批量注册|账号交易|代充|礼品卡|实习生|全职|工作资料|项目推进过程中形成/
const email = /[a-z0-9._+-]{1,80}\s*(?:@|\bat\b|\$\$)\s*[a-z\d.-]{1,70}\.[a-z]{2,12}\b/i
const dm = /私信我|请私[聊信]|站内信联系|加微信|(?:微信|wx|vx|wechat|telegram)\s*[:：=]\s*[\w-]{3,}/i
const reply = /请(?:在此|直接)?(?:回复|回帖|留言)|有意(?:者)?(?:回复|回帖|留言)/
const topics: [string, RegExp][] = [
  ['Geographic information systems', /\bGIS\b|地理信息/i],
  ['Embedded firmware', /嵌入式|固件/],
  ['Software testing', /软件测试/],
  ['Interaction design', /交互设计/],
  ['Code review', /代码评测|code review/i],
  ['Web development', /网站开发|前端开发|网页开发/],
  ['Milestone payments', /按里程碑/],
]
const budget =
  /(?:按项目计价|每个项目|预算|费用|报酬)\s*[:，：,]?\s*(\d[\d,]{0,8}(?:\s*[-–~至]\s*\d[\d,]{0,8})?\s*(?:元|人民币|美元|RMB|CNY|USD)?\s*(?:\/(?:题|单|项目|天|小时|周|月))?)/i

function parse(item: Row): RawJob | undefined {
  const url = str(item.url)
  const id = /^https:\/\/www\.v2ex\.com\/t\/(\d+)$/.exec(url)?.[1]
  const postedAt = str(item.date_published)
  const start = Date.parse(postedAt)
  const title = str(item.title)
  if (
    !id ||
    item.id !== url ||
    item.deleted ||
    item.hidden ||
    !Number.isFinite(start) ||
    start > Date.now() ||
    start + days30 <= Date.now() ||
    !title ||
    offer.test(title) ||
    email.test(title) ||
    /@|https?:|微信|\d{7}|\b(?:vx|wx)\b/i.test(title)
  )
    return
  const body = plain(str(item.content_html).slice(0, 32000))
  const all = title + ' ' + body
  if (!hiring.test(all) || !project.test(all) || skip.test(all)) return
  const contact =
    /联系|邮箱|邮件|投递/.test(body) && email.test(body)
      ? 'Email'
      : dm.test(body)
        ? 'Message'
        : reply.test(body)
          ? 'Reply'
          : undefined
  if (!contact) return
  const onsite = /坐班|驻场|线下办公|不得远程|不能远程|不接受远程|不支持远程/.test(all)
  const remote = /远程|居家办公/.test(title)
  const category = /设计师|交互设计/.test(title)
    ? 'Design'
    : /数据|GIS/.test(title)
      ? 'Data'
      : /开发|工程|代码|固件|软件|技术|小程序/.test(title)
        ? 'Engineering'
        : ''
  const city = title.match(/深圳|上海|北京|杭州|广州|南京|武汉|成都/)?.[0]
  const amount = all.match(budget)?.[1]?.trim()
  // Keep the title and structured facts. Source text often includes obfuscated
  // account names, contact details and third-party links. Leave them at V2EX.
  return {
    externalId: id,
    market: 'China',
    language: 'zh',
    url,
    postedAt,
    expiresAt: new Date(start + days30).toISOString(),
    title,
    company: 'V2EX project poster',
    employment: 'Freelance',
    contact,
    category,
    workplace: onsite ? 'On-site' : remote ? 'Remote' : '',
    location: city ? city + (onsite ? ', China' : ' · See location requirements') : '',
    salary: amount && /元|人民币|美元|RMB|CNY|USD|\//i.test(amount) ? amount : '',
    tags: ['Chinese', ...topics.filter(([, pattern]) => pattern.test(all)).map(([tag]) => tag)],
    description:
      'Project posted in Chinese. Check the original brief for scope, location requirements and contact instructions. Confirm payment terms before starting.',
  }
}

export const socialSources: Source[] = Object.entries(nodes).map(([node, label]) => {
  const homepage = 'https://www.v2ex.com/go/' + node
  const url = 'https://www.v2ex.com/feed/' + node + '.json'
  return {
    id: 'v2ex-' + node,
    name: 'V2EX · ' + label,
    homepage,
    vertical: 'freelance',
    allowEmpty: true,
    intervalHours: 12,
    async fetch() {
      const feed = await getJSON(url)
      if (
        !isRow(feed) ||
        feed.home_page_url !== homepage ||
        !Array.isArray(feed.items) ||
        !feed.items.some(
          (item) => isRow(item) && item.url && item.content_html && item.date_published && item.title,
        )
      )
        throw Error('Missing V2EX project feed')
      return feed.items.filter(isRow).flatMap((item) => parse(item) ?? [])
    },
  }
})
