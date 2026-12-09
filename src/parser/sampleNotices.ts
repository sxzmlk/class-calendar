export interface SampleNotice {
  id: string;
  label: string;
  description: string;
  text: string;
}

export const SAMPLE_NOTICES: SampleNotice[] = [
  {
    id: 'multi-task',
    label: '辅导员一文多事通知',
    description: '同时包含问卷、材料邮件和班会三个不同截止时间',
    text: `【辅导员重要通知】各位同学好，本周有三项班级事务请大家务必按时完成：
1. 寒假离校去向统计：请全体同学在明天晚上20:00前填写问卷星 https://www.wjx.cn/vm/demo2026.aspx ，不可漏填。
2. 优秀学生干事申请材料：有意向申报的同学请于下周三下午5点半前发送PDF申请表至邮箱 xuegong@example.edu.cn，邮件主题和文件命名格式：学号+姓名+评优申请表，逾期不予受理。
3. 期末诚信考试主题班会：定于本周五19:00-20:30在教三-201召开，全体同学提前10分钟到场签到。`,
  },
  {
    id: 'course-lab',
    label: '课程实验作业通知',
    description: '含学习通提交、命名格式、多条提交规范（不误拆）',
    text: `【数据结构】各位同学，实验三《二叉树与哈夫曼编码》报告已发布，请于下周五23:59前提交至学习通课程作业区（https://mooc1.chaoxing.com/work/demo123）。
提交要求：
1. 文件命名为“学号-姓名-实验三报告”，导出为PDF格式上传；
2. 代码压缩包（zip格式）随附件一起提交，严禁抄袭；
3. 每位同学独立完成，如遇系统故障请联系助教。`,
  },
  {
    id: 'exam-doc',
    label: '考试安排 + 腾讯文档分组',
    description: '含在线文档链接、日期区间与答辩时间',
    text: `各位同学，《软件工程》期末大作业分组与答辩通知如下：
请各组组长于后天中午12点前在腾讯文档 https://docs.qq.com/sheet/DQdemo2026 填写分组名单与选题（每组3-4人，仅组长填写一次即可）。
另外，期末汇报PPT和源码需在12月22日18:00前上传至雨课堂，文件命名格式：第X组+组长姓名+项目名。答辩时间为12月24日14:00-17:30，地点理科楼A305。`,
  },
];
