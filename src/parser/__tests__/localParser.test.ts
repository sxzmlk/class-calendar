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
});
