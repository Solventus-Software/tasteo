/** Choice rules of a set menu course, shared by the server and the screens. */
export interface CourseRules {
  is_required?: boolean;
  min_selections?: number;
  max_selections?: number;
}

/** Dishes a course needs. A course marked as optional can be left empty. */
export function courseMinimum(course: CourseRules, chosen: number): number {
  if (course.is_required === false && chosen === 0) return 0;
  return Math.max(course.min_selections ?? 0, course.is_required ? 1 : 0);
}

export function isCourseValid(course: CourseRules, chosen: number): boolean {
  if (chosen < courseMinimum(course, chosen)) return false;
  return !course.max_selections || chosen <= course.max_selections;
}
