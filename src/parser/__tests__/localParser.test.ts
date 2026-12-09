import { describe, expect, it } from 'vitest';
import { extractChineseDateTime } from '../chineseDate';
import { parseNoticeLocally } from '../localParser';
import { SAMPLE_NOTICES } from '../sampleNotices';

// Fixed reference date: Wednesday, 2026-12-09
const REF_DATE = new Date(2026, 11, 9, 10, 0, 0);

describe('extractChineseDateTime', () => {
  it('resolves relative day + Chinese evening time accurately', () => {
    const res = extractChineseDateTime('请于明天晚上8点半前提交', REF_DATE);
    expect(res?.deadlineDate).toBe('2026-12-10');
    expect(res?.deadlineTime).toBe('20:30');
  });

  it('resolves 本周五 and 下周三 relative to Wednesday 2026-12-09', () => {
    const fri = extractChineseDateTime('本周五19:00-20:30召开班会', REF_DATE);
    expect(fri?.deadlineDate).toBe('2026-12-11');
    expect(fri?.startTime).toBe('19:00');
    expect(fri?.deadlineTime).toBe('20:30');

    const nextWed = extractChineseDateTime('请于下周三下午5点半前发送', REF_DATE);
    expect(nextWed?.deadlineDate).toBe('2026-12-16');
    expect(nextWed?.deadlineTime).toBe('17:30');
  });

  it('picks the end of a date range and rolls over year for January dates in December', () => {
    const range = extractChineseDateTime('报名时间：12月28日至1月5日18:00截止', REF_DATE);
    expect(range?.startDate).toBe('2026-12-28');
    expect(range?.deadlineDate).toBe('2027-01-05');
    expect(range?.deadlineTime).toBe('18:00');
  });

  it('handles full-width colons and ignores numbers inside URLs', () => {
    const res = extractChineseDateTime(
      '点击 https://example.com/2025/01/02/form 并在后天晚上22：00前完成',
      REF_DATE
    );
    expect(res?.deadlineDate).toBe('2026-12-11');
    expect(res?.deadlineTime).toBe('22:00');
  });
});

describe('parseNoticeLocally', () => {
  it('splits multi-task counselor notice into 3 structured events', () => {
    const sample = SAMPLE_NOTICES.find((s) => s.id === 'multi-task')!;
    const result = parseNoticeLocally(sample.text, REF_DATE);

    expect(result.events).toHaveLength(3);

    // Task 1: 问卷星
    expect(result.events[0].title).toContain('寒假离校去向统计');
    expect(result.events[0].deadlineDate).toBe('2026-12-10');
    expect(result.events[0].deadlineTime).toBe('20:00');
    expect(result.events[0].submission.channel).toBe('问卷星');
    expect(result.events[0].submission.url).toBe('https://www.wjx.cn/vm/demo2026.aspx');

    // Task 2: 邮件 + 命名格式
    expect(result.events[1].title).toContain('优秀学生干事申请材料');
    expect(result.events[1].deadlineDate).toBe('2026-12-16');
    expect(result.events[1].deadlineTime).toBe('17:30');
    expect(result.events[1].submission.channel).toBe('邮箱提交');
    expect(result.events[1].submission.target).toContain('xuegong@example.edu.cn');
    expect(result.events[1].namingFormat).toBe('学号+姓名+评优申请表');

    // Task 3: 班会 + 教室
    expect(result.events[2].title).toContain('期末诚信考试主题班会');
    expect(result.events[2].deadlineDate).toBe('2026-12-11');
    expect(result.events[2].startTime).toBe('19:00');
    expect(result.events[2].deadlineTime).toBe('20:30');
    expect(result.events[2].submission.target).toContain('教三-201');
  });

  it('keeps single assignment with numbered requirements unified as 1 event', () => {
    const sample = SAMPLE_NOTICES.find((s) => s.id === 'course-lab')!;
    const result = parseNoticeLocally(sample.text, REF_DATE);

    expect(result.events).toHaveLength(1);
    const ev = result.events[0];
    expect(ev.course).toBe('数据结构');
    expect(ev.category).toBe('homework');
    expect(ev.deadlineDate).toBe('2026-12-18');
    expect(ev.deadlineTime).toBe('23:59');
    expect(ev.submission.channel).toBe('学习通');
    expect(ev.submission.url).toBe('https://mooc1.chaoxing.com/work/demo123');
    expect(ev.namingFormat).toBe('学号-姓名-实验三报告');
    expect(ev.requirements.length).toBeGreaterThanOrEqual(2);
  });

  it('splits multi-sentence prose notice with 3 distinct deadlines cleanly', () => {
    const sample = SAMPLE_NOTICES.find((s) => s.id === 'exam-doc')!;
    const result = parseNoticeLocally(sample.text, REF_DATE);

    expect(result.events).toHaveLength(3);
    expect(result.events[0].course).toBe('软件工程');
    expect(result.events[0].deadlineDate).toBe('2026-12-11');
    expect(result.events[0].deadlineTime).toBe('12:00');
    expect(result.events[0].submission.channel).toBe('腾讯文档');
    expect(result.events[0].submission.url).toBe('https://docs.qq.com/sheet/DQdemo2026');

    expect(result.events[1].deadlineDate).toBe('2026-12-22');
    expect(result.events[1].deadlineTime).toBe('18:00');
    expect(result.events[1].submission.channel).toBe('雨课堂');
    expect(result.events[1].namingFormat).toBe('第X组+组长姓名+项目名');

    expect(result.events[2].deadlineDate).toBe('2026-12-24');
    expect(result.events[2].startTime).toBe('14:00');
    expect(result.events[2].deadlineTime).toBe('17:30');
    expect(result.events[2].category).toBe('exam');
    expect(result.events[2].submission.target).toContain('理科楼A305');
  });

  it('splits real-world hybrid comma-list + formal numbered notice into 6 clean events', () => {
    const realNotice = `c语言机考12月11日12点， 12月12日英语四级考试，体育课理论课考试12月16或12月19，跑操12月18日截止，【2026–2027学年第1学期四史课程解锁复习暨期末考试通知】
1、复习时间：12月2日中午12:00——12月16日中午12:00（请认真完成课程任务点安排，低于90%无考试资格，无法进入考试系统）（12月2日中午12:00开始，所有章节解锁）
2、考试时间、考试科目：12月16日中午12:40—13:40《改革开放史》、《社会主义发展史》、《党史》、《新中国史》(请提前10分钟进入超星手机端学习通APP)

详细内容见附件`;

    const result = parseNoticeLocally(realNotice, REF_DATE);
    expect(result.events).toHaveLength(6);

    // 1. C语言机考
    expect(result.events[0].title).toBe('C语言机考');
    expect(result.events[0].deadlineDate).toBe('2026-12-11');
    expect(result.events[0].deadlineTime).toBe('12:00');
    expect(result.events[0].category).toBe('exam');

    // 2. 英语四级考试
    expect(result.events[1].title).toBe('英语四级考试');
    expect(result.events[1].deadlineDate).toBe('2026-12-12');
    expect(result.events[1].category).toBe('exam');

    // 3. 体育课理论课考试（省略日/号 + 备选日期）
    expect(result.events[2].title).toBe('体育课理论课考试');
    expect(result.events[2].deadlineDate).toBe('2026-12-16');
    expect(result.events[2].category).toBe('exam');
    expect(result.events[2].requirements.some((r) => r.includes('12月16或12月19'))).toBe(true);

    // 4. 跑操截止
    expect(result.events[3].title).toBe('跑操截止');
    expect(result.events[3].deadlineDate).toBe('2026-12-18');
    expect(result.events[3].category).toBe('activity');

    // 5. 四史课程复习与任务点截止（双破折号区间）
    expect(result.events[4].course).toBe('四史课程');
    expect(result.events[4].title).toBe('四史课程 · 复习与任务点截止');
    expect(result.events[4].startDate).toBe('2026-12-02');
    expect(result.events[4].startTime).toBe('12:00');
    expect(result.events[4].deadlineDate).toBe('2026-12-16');
    expect(result.events[4].deadlineTime).toBe('12:00');
    expect(result.events[4].category).toBe('homework');
    expect(result.events[4].requirements.some((r) => r.includes('90%'))).toBe(true);

    // 6. 四史课程期末考试（学习通 + 4 门科目）
    expect(result.events[5].course).toBe('四史课程');
    expect(result.events[5].title).toBe('四史课程 · 期末考试');
    expect(result.events[5].deadlineDate).toBe('2026-12-16');
    expect(result.events[5].startTime).toBe('12:40');
    expect(result.events[5].deadlineTime).toBe('13:40');
    expect(result.events[5].category).toBe('exam');
    expect(result.events[5].submission.channel).toBe('学习通');
    expect(result.events[5].requirements.some((r) => r.includes('提前10分钟'))).toBe(true);
    expect(result.events[5].requirements.some((r) => r.includes('《改革开放史》'))).toBe(true);
  });
});
