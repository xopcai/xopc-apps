const text = (key, label, required = false) => ({ key, label, type: 'string', required });
const note = (label = '备注') => ({ key: 'note', label, type: 'string', multiline: true });
const date = (key, label, options = {}) => ({ key, label, type: 'date', ...options });
const number = (key, label, options = {}) => ({ key, label, type: 'number', ...options });
const select = (key, label, values) => ({ key, label, type: 'enum', values });
const flow = (label, ...values) => ({ label, values });
const amount = (label = '金额（元）') => number('amount', label, { required: true, step: '0.01' });

export const apps = [
  {
    id: 'meal-planner', names: ['一周菜单', 'Meal Planner'],
    description: ['按日期安排早餐、午餐和晚餐，记下备餐材料。', 'Plan meals by date and keep prep ingredients beside each dish.'],
    categories: ['food', 'home'], collection: 'meals', action: '添加餐食', empty: '安排这一周的第一餐。',
    fields: [text('title', '菜名', true), date('date', '用餐日期', { required: true, today: true }), select('slot', '餐次', ['早餐', '午餐', '晚餐', '加餐']), note('食材和备餐步骤')],
    status: flow('用餐状态', '待准备', '已备餐', '已用餐'), dateSort: 'date', sample: '番茄鸡蛋面',
  },
  {
    id: 'grocery-list', names: ['采购清单', 'Grocery List'],
    description: ['按分类整理待买商品，到店逐项勾选。', 'Group groceries by aisle and check them off while shopping.'],
    categories: ['shopping', 'food'], collection: 'groceries', action: '添加商品', empty: '把要买的东西写下来。',
    fields: [text('title', '商品', true), text('quantity', '数量或规格'), select('category', '货架分类', ['蔬果', '肉蛋奶', '主食', '零食饮品', '清洁与日用', '其他']), note()],
    status: flow('采购状态', '待买', '已买'), group: 'category', sample: '鸡蛋',
  },
  {
    id: 'pantry-tracker', names: ['食材保质期', 'Pantry Tracker'],
    description: ['记录库存和保质期，优先用掉快到期的食材。', 'Track pantry stock and use ingredients with the closest expiry first.'],
    categories: ['food', 'home'], collection: 'pantry_items', action: '添加食材', empty: '记录一件冰箱或橱柜里的食材。',
    fields: [text('title', '食材', true), text('quantity', '剩余数量'), date('expiry', '到期日'), select('location', '存放位置', ['冷藏', '冷冻', '常温']), note()],
    status: flow('库存状态', '在库', '已用完'), due: 'expiry', sample: '酸奶',
  },
  {
    id: 'home-maintenance', names: ['家庭维护', 'Home Maintenance'],
    description: ['安排家务保养、保修检查和缴费等定期事务。', 'Track home maintenance, warranty checks, and recurring household errands.'],
    categories: ['home', 'life'], collection: 'home_tasks', action: '添加事项', empty: '添加一项需要按时处理的家庭事务。',
    fields: [text('title', '事项', true), select('category', '类型', ['保养', '保修', '缴费', '维修', '其他']), date('due', '计划日期'), note('处理说明')],
    status: flow('处理状态', '待处理', '处理中', '已完成'), due: 'due', sample: '更换净水器滤芯',
  },
  {
    id: 'pet-care', names: ['宠物照料', 'Pet Care'],
    description: ['记录喂养、清洁和照料计划，按宠物查看安排。', 'Plan feeding, grooming, and care routines for each pet.'],
    categories: ['home', 'life'], collection: 'pet_tasks', action: '添加照料', empty: '记下宠物下一次要做的事。',
    fields: [text('title', '事项', true), text('pet', '宠物名字', true), date('due', '计划日期'), note('照料说明')],
    status: flow('照料状态', '待完成', '已完成'), due: 'due', group: 'pet', sample: '清洗饮水机', fixture: { pet: '团子' },
  },
  {
    id: 'gift-planner', names: ['礼物计划', 'Gift Planner'],
    description: ['为亲友记录纪念日、礼物想法、预算和准备进度。', 'Track gift ideas, budgets, and preparation for important dates.'],
    categories: ['relationships', 'shopping'], collection: 'gifts', action: '添加礼物', empty: '记下一份想送的礼物。',
    fields: [text('title', '礼物想法', true), text('person', '送给谁'), date('due', '需要日期'), number('budget', '预算（元）', { step: '0.01' }), note()],
    status: flow('准备状态', '想法', '已备好', '已送出'), due: 'due', sample: '手写相册',
  },
  {
    id: 'personal-expenses', names: ['日常记账', 'Daily Expenses'],
    description: ['随手记账，按分类查看本月开支。', 'Log everyday expenses and see what each category costs this month.'],
    categories: ['finance', 'life'], collection: 'expenses', action: '记一笔', empty: '记下第一笔日常开支。',
    fields: [text('title', '支出项目', true), amount(), date('date', '支出日期', { today: true, required: true }), select('category', '分类', ['餐饮', '交通', '居家', '购物', '娱乐', '其他']), note()],
    summary: { field: 'amount', date: 'date', label: '本月支出', group: 'category' }, sample: '周末买菜', fixture: { amount: '38.50' },
  },
  {
    id: 'fitness-log', names: ['训练日志', 'Training Log'],
    description: ['按次记录训练项目、组数、次数和时长，回顾本月训练量。', 'Log sets, reps, and exercise duration and see your monthly training volume.'],
    categories: ['health', 'life'], collection: 'training_sessions', action: '添加训练', empty: '记录一次训练。',
    fields: [text('title', '训练项目', true), date('date', '训练日期', { today: true, required: true }), number('minutes', '时长（分钟）', { required: true, min: 1, max: 1440 }), number('sets', '组数'), number('reps', '每组次数'), note()],
    summary: { field: 'minutes', date: 'date', label: '本月训练', unit: '分钟' }, sample: '游泳', fixture: { minutes: '30' },
  },
  {
    id: 'sleep-journal', names: ['睡眠记录', 'Sleep Journal'],
    description: ['记下每晚睡眠时长、主观感受和睡前习惯，回看本月平均时长。', 'Record sleep duration and how you felt, then review the monthly average.'],
    categories: ['health', 'life'], collection: 'sleep_entries', action: '记录睡眠', empty: '记录昨晚的睡眠。',
    fields: [text('title', '睡前习惯', true), date('date', '起床日期', { today: true, required: true }), number('hours', '睡眠小时数', { required: true, min: 0.1, max: 24, step: '0.1' }), select('rating', '醒来感受', ['精神', '一般', '疲倦']), note()],
    summary: { field: 'hours', date: 'date', label: '本月平均睡眠', unit: '小时', average: true }, sample: '睡前阅读', fixture: { hours: '7.5' },
  },
  {
    id: 'packing-list', names: ['出行打包清单', 'Packing List'],
    description: ['按行李分类整理物品，记录待装和已装。', 'Group items by luggage category and confirm what has been packed.'],
    categories: ['travel', 'utility'], collection: 'packing_items', action: '添加物品', empty: '添加出行要带的第一件物品。',
    fields: [text('title', '物品', true), select('category', '分类', ['证件', '衣物', '电子设备', '洗漱', '其他']), text('quantity', '数量'), note()],
    status: flow('打包状态', '待装', '已装'), group: 'category', sample: '充电器',
  },
  {
    id: 'study-planner', names: ['学习计划', 'Study Planner'],
    description: ['跟踪学习目标、课程进度和复习日期。', 'Track learning goals, course progress, and review dates.'],
    categories: ['learning', 'productivity'], collection: 'study_items', action: '添加学习目标', empty: '设定一个接下来要学习的主题。',
    fields: [text('title', '学习主题', true), text('course', '课程或资料'), date('due', '复习日期'), note('练习与复盘')],
    status: flow('学习状态', '待学习', '学习中', '已复习'), due: 'due', sample: '日语自我介绍',
  },
  {
    id: 'watchlist', names: ['观影与演出清单', 'Watchlist'],
    description: ['收藏想看的影视和演出，记录已看作品和感想。', 'Keep films and live shows to see, then save your impressions.'],
    categories: ['leisure', 'relationships'], collection: 'watch_items', action: '加入清单', empty: '收藏一部想看的作品。',
    fields: [text('title', '作品名称', true), select('kind', '类型', ['电影', '剧集', '演出', '纪录片']), date('date', '计划日期'), note('观后感')],
    status: flow('观看状态', '想看', '观看中', '已看'), group: 'kind', sample: '周末纪录片',
  },
  {
    id: 'garden-log', names: ['植物养护', 'Plant Care'],
    description: ['记录植物状态、上次养护和下次检查日期。', 'Keep track of plant care, notes, and the next check date.'],
    categories: ['leisure', 'home'], collection: 'plants', action: '添加养护事项', empty: '添加一项植物养护计划。',
    fields: [text('title', '养护事项', true), text('plant', '植物'), date('last', '上次养护'), date('due', '下次检查'), note()],
    status: flow('养护状态', '待养护', '已养护'), due: 'due', sample: '检查绿萝盆土',
  },
  {
    id: 'client-followups', names: ['客户跟进台', 'Client Follow-ups'],
    description: ['记录客户沟通、下一步和跟进日期。', 'Track conversations, next steps, and due dates for each client.'],
    categories: ['business', 'productivity'], collection: 'followups', action: '添加跟进', empty: '记录一件需要跟进的客户事项。',
    fields: [text('title', '下一步', true), text('client', '客户', true), date('due', '跟进日期'), note('沟通摘要')],
    status: flow('跟进状态', '待联系', '已沟通', '已完成'), due: 'due', sample: '确认项目预算', fixture: { client: '示例工作室' },
  },
  {
    id: 'delivery-review', names: ['交付验收台', 'Delivery Review'],
    description: ['跟踪交付物、评审反馈和验收进度。', 'Track deliverables, reviewer feedback, and sign-off.'],
    categories: ['business', 'productivity'], collection: 'deliverables', action: '添加交付物', empty: '添加第一个待验收的交付物。',
    fields: [text('title', '交付物', true), text('project', '项目'), date('due', '交付日期'), note('评审反馈与待改事项')],
    status: flow('验收状态', '准备中', '待验收', '待修改', '已验收'), due: 'due', sample: '新版首页',
  },
  {
    id: 'invoice-tracker', names: ['收款追踪', 'Payment Tracker'],
    description: ['记录应收款、到账和逾期，汇总仍待收取的金额。', 'Track receivables, due dates, and what is still outstanding.'],
    categories: ['business', 'finance'], collection: 'payments', action: '添加应收款', empty: '添加一笔待收款。',
    fields: [text('title', '款项', true), text('client', '付款方'), amount('应收金额（元）'), date('due', '应收日期'), note()],
    status: flow('收款状态', '待收款', '已催收', '已到账'), due: 'due', summary: { field: 'amount', outstanding: true, label: '待收合计' },
    sample: '设计项目尾款', fixture: { amount: '1500' },
  },
  {
    id: 'content-calendar', names: ['内容排期', 'Content Calendar'],
    description: ['从选题到发布，跟踪渠道、发布日期和链接。', 'Schedule ideas by channel and track them from draft to publication.'],
    categories: ['productivity', 'business'], collection: 'content_items', action: '添加选题', empty: '记录下一条想发布的内容。',
    fields: [text('title', '选题', true), text('channel', '发布渠道'), date('due', '计划发布日期'), text('url', '发布链接'), note('提纲或素材')],
    status: flow('发布状态', '选题', '起草中', '待发布', '已发布'), due: 'due', sample: '独立开发周报',
  },
  {
    id: 'event-planner', names: ['聚会筹备', 'Event Planner'],
    description: ['为聚会整理要办的事、负责人和完成时间。', 'Plan gatherings with tasks, owners, and dates.'],
    categories: ['relationships', 'leisure'], collection: 'event_tasks', action: '添加准备事项', empty: '添加一项聚会准备事项。',
    fields: [text('title', '事项', true), text('event', '聚会', true), text('owner', '负责人'), date('due', '完成日期'), note()],
    status: flow('筹备状态', '待安排', '准备中', '已完成'), due: 'due', group: 'event',
    sample: '确认餐厅人数', fixture: { event: '周末聚会' },
  },
  {
    id: 'lent-items', names: ['借出归还', 'Lent Items'],
    description: ['登记借出去的物品，按约定归还日期跟踪。', 'Track things you lend and when you expect to get them back.'],
    categories: ['utility', 'relationships'], collection: 'loans', action: '添加借出物品', empty: '登记第一件借出的物品。',
    fields: [text('title', '物品', true), text('person', '借给谁', true), date('start', '借出日期', { today: true }), date('due', '归还日期'), note()],
    status: flow('归还状态', '借出中', '已归还'), due: 'due', sample: '露营椅', fixture: { person: '小林' },
  },
  {
    id: 'decision-log', names: ['决策日志', 'Decision Log'],
    description: ['记录决定、考虑过的方案和复查日期。', 'Record decisions, their rationale, and a date to review the outcome.'],
    categories: ['productivity', 'learning'], collection: 'decisions', action: '记录决定', empty: '记录一个以后值得回看的决定。',
    fields: [text('title', '决定', true), date('date', '决定日期', { today: true }), date('due', '复查日期'), note('依据与备选方案')],
    status: flow('复查状态', '待复查', '已复查'), due: 'due', sample: '试行每周集中采购',
  },
];
