'use strict';
// Historical enrollment policy shared by dated attendance read/write and
// aggregate reports. If legacy imports overlap, the latest effective
// enrollment (start_date DESC, id DESC) wins for a given student/day.
// The subquery is correlated on student ID, not classroom ID: a pupil
// must never appear in two rooms on the same school day.
function effectiveEnrollmentCondition(alias='e'){
 if(!/^[a-z][a-z0-9_]*$/.test(alias))
  throw Error('invalid_enrollment_alias');
 return `AND ${alias}.id=(
  SELECT x.id FROM student_enrollments x
  WHERE x.student_id=${alias}.student_id
   AND x.start_date<=? AND (x.end_date IS NULL OR x.end_date>?)
  ORDER BY x.start_date DESC,x.id DESC LIMIT 1
 )`;
}
const effectiveEnrollmentArgs=day=>[day,day];
module.exports={effectiveEnrollmentCondition,effectiveEnrollmentArgs};
