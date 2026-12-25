// Nội dung phần Luyện nói tiếng Anh. Mỗi mục có mã cố định vì lịch sử và máy chủ tham chiếu theo mã.
// words: từ và cụm từ nên thử dùng. partner: lời của người đối thoại trong kịch bản có sẵn (chạy khi không có AI).
export const SPEAKING_LEVELS = [
  { id: 'a2', name: 'Cơ bản', cefr: 'A2', seconds: 40, hint: 'Câu ngắn, chủ đề quen thuộc' },
  { id: 'b1', name: 'Trung cấp', cefr: 'B1', seconds: 60, hint: 'Kể chuyện, nêu ý kiến và lý do' },
  { id: 'b2', name: 'Khá', cefr: 'B2', seconds: 90, hint: 'Lập luận, so sánh, tình huống công việc' }
]

export const ACTIVITIES = {
  topic: { name: 'Chủ đề hằng ngày', icon: 'calendar', desc: 'Nói về một chủ đề ngắn, mỗi ngày một câu hỏi mới.' },
  roleplay: { name: 'Đóng vai nơi làm việc', icon: 'briefcase', desc: 'Trò chuyện với đồng nghiệp, quản lý hoặc khách hàng.' },
  shadowing: { name: 'Nghe và nói lại', icon: 'speaker', desc: 'Nghe một câu, nói lại, rồi xem từ nào bị sót.' },
  free: { name: 'Trò chuyện tự do', icon: 'chat', desc: 'Nói về bất cứ điều gì với người bạn AI.', needsAi: true }
}

export const TOPIC_PROMPTS = [
  { id: 'ta1', level: 'a2', text: 'Tell me about your daily routine.', vi: 'Kể về một ngày bình thường của bạn.', words: ['wake up', 'usually', 'after class', 'in the evening', 'before bed'] },
  { id: 'ta2', level: 'a2', text: 'What do you like to do in your free time?', vi: 'Bạn thích làm gì khi rảnh?', words: ['free time', 'favorite', 'with my friends', 'relax', 'because'] },
  { id: 'ta3', level: 'a2', text: 'Describe your best friend.', vi: 'Miêu tả người bạn thân nhất.', words: ['friendly', 'we met', 'together', 'helpful', 'similar'] },
  { id: 'ta4', level: 'a2', text: 'Talk about your university.', vi: 'Nói về trường đại học của bạn.', words: ['campus', 'major', 'library', 'classmates', 'my favorite subject'] },
  { id: 'ta5', level: 'a2', text: 'What food do you enjoy, and how is it made?', vi: 'Bạn thích món gì và món đó làm thế nào?', words: ['delicious', 'ingredients', 'fresh', 'first', 'then'] },
  { id: 'tb1', level: 'b1', text: 'Describe a challenge you faced recently and how you dealt with it.', vi: 'Kể về một khó khăn gần đây và cách bạn xử lý.', words: ['challenge', 'at first', 'decided to', 'as a result', 'learned'] },
  { id: 'tb2', level: 'b1', text: 'Do you prefer working alone or in a team? Why?', vi: 'Bạn thích làm một mình hay theo nhóm? Vì sao?', words: ['prefer', 'on the other hand', 'share ideas', 'focus', 'for example'] },
  { id: 'tb3', level: 'b1', text: 'How has technology changed the way you study?', vi: 'Công nghệ đã thay đổi cách bạn học ra sao?', words: ['online', 'compared to', 'convenient', 'distracted', 'in my opinion'] },
  { id: 'tb4', level: 'b1', text: 'Talk about a skill you want to learn this year.', vi: 'Nói về một kỹ năng bạn muốn học trong năm nay.', words: ['improve', 'practice', 'plan', 'useful for', 'step by step'] },
  { id: 'tb5', level: 'b1', text: 'Describe a place you would recommend to a visitor.', vi: 'Giới thiệu một nơi bạn muốn du khách ghé thăm.', words: ['recommend', 'located', 'well known for', 'worth visiting', 'atmosphere'] },
  { id: 'tc1', level: 'b2', text: 'Should companies let employees work from home? Explain your view.', vi: 'Công ty có nên cho nhân viên làm việc tại nhà không?', words: ['flexibility', 'productivity', 'communication', 'however', 'balance'] },
  { id: 'tc2', level: 'b2', text: 'Describe a decision you made with limited information.', vi: 'Kể về một quyết định khi bạn chưa có đủ thông tin.', words: ['assumption', 'risk', 'priority', 'eventually', 'in hindsight'] },
  { id: 'tc3', level: 'b2', text: 'How will artificial intelligence affect graduate jobs?', vi: 'Trí tuệ nhân tạo sẽ ảnh hưởng thế nào tới việc làm của sinh viên mới ra trường?', words: ['automate', 'replace', 'adapt', 'opportunity', 'whereas'] },
  { id: 'tc4', level: 'b2', text: 'What makes feedback useful? Give an example from your experience.', vi: 'Góp ý thế nào thì hữu ích? Cho ví dụ của bạn.', words: ['constructive', 'specific', 'defensive', 'improve', 'instead of'] },
  { id: 'tc5', level: 'b2', text: 'Is it better to be a specialist or a generalist early in your career?', vi: 'Mới đi làm thì nên giỏi sâu một việc hay biết nhiều việc?', words: ['expertise', 'versatile', 'trade-off', 'career path', 'in the long run'] }
]

export const ROLEPLAYS = [
  {
    id: 'ra1', level: 'a2', title: 'First day at the office', vi: 'Ngày đầu đi làm: làm quen với đồng nghiệp', who: 'Anna, a friendly teammate',
    goal: 'Giới thiệu bản thân và hỏi đồng nghiệp ít nhất một câu.', words: ['nice to meet you', 'I just started', 'which team', 'where is', 'thank you'],
    partner: ["Hi! I'm Anna. Are you new here?", 'Welcome! What will you do in the team?', 'That sounds great. Where did you study?', 'Do you have any questions about the office?', "Good question. Let's have lunch together at twelve. See you then!"]
  },
  {
    id: 'ra2', level: 'a2', title: 'Asking for help', vi: 'Nhờ đồng nghiệp giúp khi máy tính bị lỗi', who: 'Ben from IT support',
    goal: 'Nói rõ máy bị lỗi gì và cảm ơn.', words: ['my laptop', 'does not work', 'since this morning', 'could you', 'thank you'],
    partner: ["Hello, IT support, this is Ben. What's the problem?", 'I see. When did it start?', 'Did you try to restart it?', 'OK. Can you bring it to my desk after lunch?', "Perfect. I'll fix it for you this afternoon. Bye!"]
  },
  {
    id: 'rb1', level: 'b1', title: 'Moving a deadline', vi: 'Xin dời hạn nộp với quản lý', who: 'Mr. Harris, your manager',
    goal: 'Nêu lý do, đề xuất hạn mới và cách bảo đảm hạn đó.', words: ['deadline', 'behind schedule', 'the reason is', 'could we', 'make sure'],
    partner: ['Hi, you wanted to talk about the report?', 'I see. What is causing the delay?', 'How much more time do you need?', 'The client is waiting for it. What can we send them on Friday?', "That's reasonable. Please update me tomorrow. Thanks for telling me early."]
  },
  {
    id: 'rb2', level: 'b1', title: 'A small daily meeting', vi: 'Báo cáo ngắn trong buổi họp nhóm hằng ngày', who: 'Maya, the team lead',
    goal: 'Nói việc đã làm, việc sắp làm và điều đang vướng.', words: ['yesterday I finished', 'today I will', 'I am stuck on', 'I need', 'by the end of the day'],
    partner: ["Good morning! What did you work on yesterday?", 'Nice. What are you planning to do today?', 'Is anything blocking you?', 'Who could help you with that?', "Good plan. Let's check again this afternoon. Thank you!"]
  },
  {
    id: 'rc1', level: 'b2', title: 'An unhappy client', vi: 'Xử lý khách hàng không hài lòng', who: 'Ms. Clark, an unhappy client',
    goal: 'Xin lỗi, hỏi rõ vấn đề, đưa ra giải pháp có thời hạn cụ thể.', words: ['I apologize', 'I understand', 'look into', 'in the meantime', 'I will get back to you by'],
    partner: ['I was promised delivery on Monday, and today is Thursday. This is unacceptable.', 'This has already cost us a customer. What exactly happened?', 'So what are you going to do about it?', "And how do I know this won't happen again?", 'All right. I will wait for your email this afternoon.']
  },
  {
    id: 'rc2', level: 'b2', title: 'Disagreeing politely', vi: 'Không đồng ý một cách lịch sự trong cuộc họp', who: 'Daniel, a senior colleague',
    goal: 'Nêu điểm đồng ý, lý do phản đối và một phương án khác.', words: ['I see your point', 'however', 'my concern is', 'what if we', 'evidence'],
    partner: ['I think we should launch next week, even without user testing.', 'Testing takes time, and our competitor launches this month.', 'What would you suggest instead?', 'How long would that take, and who would do it?', "Fair enough. Let's present both options to the manager."]
  }
]

export const SHADOWING = [
  { id: 'sa1', level: 'a2', title: 'Giới thiệu bản thân', lines: ['Hello, my name is Minh.', 'I study software engineering.', 'I live in Ho Chi Minh City.', 'I like reading and playing football.', 'Nice to meet you.'] },
  { id: 'sa2', level: 'a2', title: 'Ở văn phòng', lines: ['Good morning, how are you today?', 'Could you help me, please?', 'Where is the meeting room?', 'I will send you an email.', 'Thank you for your time.'] },
  { id: 'sb1', level: 'b1', title: 'Nói về kinh nghiệm', lines: ['I worked on this project with three classmates.', 'I was responsible for the design of the website.', 'At first, we did not have enough time.', 'We decided to focus on the most important features.', 'In the end, our teacher was happy with the result.'] },
  { id: 'sb2', level: 'b1', title: 'Trong cuộc họp', lines: ['Let me explain the main idea first.', 'I agree with you, but I have one question.', 'Could you say that again more slowly?', 'I will finish this task before Friday.', 'Let us talk about it again tomorrow morning.'] },
  { id: 'sc1', level: 'b2', title: 'Thuyết phục', lines: ['Although the budget is limited, I believe the plan is realistic.', 'The results suggest that customers value speed over price.', 'If we start this week, we could launch before the holidays.', 'I understand your concern, and here is how we can reduce the risk.', 'I would recommend testing it with a small group first.'] },
  { id: 'sc2', level: 'b2', title: 'Phỏng vấn', lines: ['I would describe myself as curious, organized and reliable.', 'What attracted me to this role is the chance to work with real clients.', 'One mistake taught me to ask questions as early as possible.', 'I thrive in teams where people share feedback openly.', 'Could you tell me what success looks like in the first three months?'] }
]

export const FREE_STARTERS = ['Hi! What would you like to talk about today?', "Hello! How has your week been so far?", "Hi there! Tell me something interesting that happened to you recently."]
export const FREE_CLOSING = 'It was great talking with you. See you next time!'
export const FREE_TURNS = 6 // số lượt của người học trong một buổi trò chuyện tự do

const BANK = { topic: TOPIC_PROMPTS, roleplay: ROLEPLAYS, shadowing: SHADOWING }
const FREE_ITEM = { id: 'free', title: 'Free conversation', vi: 'Trò chuyện tự do', words: [] }

export const isLevel = (id) => SPEAKING_LEVELS.some((l) => l.id === id)
export const itemsOf = (activity, level) => (BANK[activity] || []).filter((x) => x.level === level)
export const findItem = (activity, id) => (activity === 'free' ? FREE_ITEM : (BANK[activity] || []).find((x) => x.id === id) || null)
export const itemTitle = (activity, item) => (activity === 'topic' ? item.text : item.title)
// Số lượt nói của người học trong một buổi.
export const turnsOf = (activity, item) => ({ topic: 1, free: FREE_TURNS, roleplay: item.partner?.length - 1, shadowing: item.lines?.length })[activity]

// Chủ đề của hôm nay: ai mở trong cùng một ngày cũng thấy cùng một câu, đổi mỗi ngày.
export function topicOfDay(level, now = new Date()) {
  const list = itemsOf('topic', level)
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000)
  return list[day % list.length]
}
