export class DoublyLinkedListNode<T> {
  previous: DoublyLinkedListNode<T> | null = null;
  next: DoublyLinkedListNode<T> | null = null;

  constructor(readonly value: T) {}
}

export class DoublyLinkedList<T> {
  head: DoublyLinkedListNode<T> | null = null;
  tail: DoublyLinkedListNode<T> | null = null;
  length = 0;

  static from<T>(values: readonly T[]): DoublyLinkedList<T> {
    const list = new DoublyLinkedList<T>();
    for (const value of values) list.append(value);
    return list;
  }

  static fromStack<T>(stack: readonly T[]): DoublyLinkedList<T> {
    const list = new DoublyLinkedList<T>();
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      list.append(stack[index]);
    }
    return list;
  }

  static shuffled<T>(
    values: readonly T[],
    random: () => number = Math.random
  ): DoublyLinkedList<T> {
    return DoublyLinkedList.from(DoublyLinkedList.shuffledValues(values, random));
  }

  static shuffledValues<T>(
    values: readonly T[],
    random: () => number = Math.random
  ): T[] {
    const shuffledValues = [...values];
    for (let index = shuffledValues.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      [shuffledValues[index], shuffledValues[swapIndex]] = [
        shuffledValues[swapIndex],
        shuffledValues[index],
      ];
    }
    if (
      shuffledValues.length > 1 &&
      shuffledValues.every((value, index) => Object.is(value, values[index]))
    ) {
      shuffledValues.push(shuffledValues.shift()!);
    }
    return shuffledValues;
  }

  append(value: T): DoublyLinkedListNode<T> {
    const node = new DoublyLinkedListNode(value);
    node.previous = this.tail;

    if (this.tail) {
      this.tail.next = node;
    } else {
      this.head = node;
    }

    this.tail = node;
    this.length += 1;
    return node;
  }

  find(predicate: (value: T) => boolean): DoublyLinkedListNode<T> | null {
    let node = this.head;
    while (node) {
      if (predicate(node.value)) return node;
      node = node.next;
    }
    return null;
  }

  getNextNodes(
    node: DoublyLinkedListNode<T> | null,
    limit: number
  ): DoublyLinkedListNode<T>[] {
    const result: DoublyLinkedListNode<T>[] = [];
    let next = node?.next ?? null;

    while (next && result.length < limit) {
      result.push(next);
      next = next.next;
    }

    return result;
  }
}
