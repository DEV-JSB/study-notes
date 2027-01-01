# Unity null — `==`는 본체를 묻고, `?.` `??` `is`는 껍데기만 묻는다

> Unity · null 검사 · 2026-12-09 — 심장이 비는 그림과 직접 눌러 보는 그림은 [unity-null.html](unity-null.html)
>
> 앞 노트: [Unity 오브젝트는 둘이다 — C# 세계와 C++ 세계](two-worlds.md). 이 노트는 그 노트의 "껍데기만 남은 상태" 위에서 시작한다
>
> 실습 원본: [unity-study / 09.UnityNull](https://github.com/DEV-JSB/unity-study/tree/main/Assets/Chapter/09.UnityNull)

## 발단

나만의 C# 컨벤션 중에 "Unity 오브젝트에는 `?.`를 쓰지 않는다"가 있다. 이유를 처음 빈손으로 꺼내 봤을 때(2026-12-08)는 이렇게 말했다.

> Destroy를 해도 GC Collect가 되어야 사라지니, null 체크를 안심하면 안 된다.

[두 세계 노트](two-worlds.md)와 09 실습을 거친 다음 날, 노트를 덮고 모의 면접으로 다시 꺼냈다. "`?.`도 null 검사해 주는데 왜 쓰면 안 되나"에는 이렇게 답했다.

> 진짜 게임 오브젝트는 Native 엔진 영역에 있다. Destroy를 하면 Update 루프가 끝나야 완전히 삭제되고, 그 이후에 Mono의 오브젝트가 삭제된다. Native에서만 사라졌을 때 `?.` 검사는 그걸 검사할 수 없어서 null이 아니라고 판정한다.

"같은 상황에 `==`는 왜 잡아내나"에는 "`==`와 `!=`는 Unity가 연산자 오버로딩을 해 뒀고, `?.`와 `??`는 정의되어 있지 않다"고 답했다. 방향은 맞았다. 그런데 그다음 질문들에서 막혔다.

- `?.`와 `??`는 Unity가 깜빡한 건가, 일부러 안 만든 건가 → 몰랐다
- Destroy된 적에게 `?.`로 `TakeDamage`를 부르면 에러가 나나 → "안 나고, 실측했을 때 체력도 깎였는데 왜인지 모르겠다. 메모리가 터지지 않나?"
- 같은 프레임에 `!=`가 통과하면 실전에서 무슨 버그가 되나 → 몰랐다
- 인터페이스 타입 변수로 `!=`를 쓰면 막히나 → 몰랐다
- `enemy ?? boss`에 죽은 적을 넣으면 무엇이 골라지나 → "`enemy`가 null이면 `boss`, 아니면 `enemy`"까지만. 죽은 적에 적용하지 못했다

게임 장면으로 옮기면 이렇다. 적을 죽이면 100골드를 준다. 적이 죽은 뒤에도 다른 스크립트가 `enemy?.TakeDamage(10)`을 부른다. `?.`가 걸러 줄 거라 믿었는데, 에러 한 줄 없이 사망 처리가 다시 돌고 100골드가 또 들어온다.

**한 줄 결론: Unity가 바꿔 둔 건 `==`와 `!=`(그리고 `if (enemy)`)뿐이고, 이것들만 C++ 본체가 살아 있는지 묻는다. `?.` `??` `is`는 C# 언어가 바꾸는 걸 허락하지 않아서 C# 껍데기만 본다. 그런데 Destroy된 적도 껍데기는 멀쩡하니 함수가 에러 없이 돌아 버린다. 그리고 `==`조차 "생존 체크"는 아니다.**

## 1. Destroy는 심장만 비운다 — 껍데기에 적힌 건 그대로다

[두 세계 노트](two-worlds.md#3-unity-오브젝트-하나--껍데기--본체)에서 본 대로, Unity 오브젝트 하나는 C# 껍데기와 C++ 본체 두 개다. 캐릭터 몸으로 그리면 본체는 **몸 안의 심장**이고, 껍데기는 **겉몸**이다 (그림은 [unity-null.html](unity-null.html)).

복기하면서 하나를 잘못 알고 있던 게 드러났다. 오브젝트에 붙은 스크립트와 그 정보까지 전부 본체(C++)인 줄 알았다. 그래서 Destroy하면 다 사라진다고 생각했다. 실제로 C++에 있는 건 엔진이 다루는 데이터뿐이다.

| | 심장 = C++ 본체 | 겉몸 = C# 껍데기 |
|---|---|---|
| 들어 있는 것 | Transform의 위치, Rigidbody 같은 물리, 렌더러, "이 스크립트가 어느 GameObject에 붙어 있나" 같은 엔진 쪽 연결 | **내가 짠 스크립트의 필드**(`_hp`, `_isDead`), 본체를 찾아가는 주소 |
| `Destroy` 뒤 | 현재 Update 루프가 끝나면 지워진다 | 그대로 있다. 필드 값도 그대로 |
| 누가 치우나 | 엔진 (`Destroy`) | GC. 단, **아무 변수도 가리키지 않을 때만** |

그래서 Destroy된 적의 상태는 시점마다 이렇다.

| 시점 | 겉몸 (C# 껍데기) | 심장 (C++ 본체) |
|---|---|---|
| 살아 있음 | 있음 | 있음 |
| `Destroy` 바로 뒤 (같은 프레임) | 있음 | **아직 있음** |
| 다음 프레임 | 있음 (`enemy` 필드가 붙잡고 있다) | 지워짐 |
| 그다음 코드가 `enemy = null;`을 넣은 뒤 | 붙잡는 변수가 없으니 언젠가 GC가 치운다 | 이미 지워져 있음 |

본체를 지우는 것은 `Destroy`다. `Destroy` 없이 `enemy = null;`만 하면 변수만 비고, 본체는 그대로 살아 있다.

복기 뒤에 이런 질문이 나왔다. "껍데기가 계속 남는다면, `?.`는 평생 속는 거냐?" 답은 **변수가 껍데기를 붙잡고 있는 동안은 계속 속는다**이다. GC는 아무도 가리키지 않는 것만 치우고, 우리 변수를 null로 바꿔 주지 않는다 (C# 언어 표준). `?.`가 속지 않게 되는 건 코드가 직접 `enemy = null;`을 넣었을 때, 또는 `enemy` 필드를 가진 객체 자체가 사라졌을 때뿐이다.

## 2. 같은 적에게 여섯 가지로 물었다 — 09 실습

09 실습에서 적 하나와 보스 하나를 만들고, 적에게 `Destroy(enemy.gameObject)`를 부른 뒤 **다음 프레임**에 여섯 가지 방법으로 물었다. 아래는 Console에 찍힌 값 그대로다.

| 묻는 코드 | 다음 프레임 결과 |
|---|---|
| `enemy == null` | `True` |
| `enemy is null` | `False` |
| `enemy?.TakeDamage(10);` | **불림** (체력 60 → 50). 그 뒤 `transform` 줄에서 `MissingReferenceException` |
| `if (enemy != null) enemy.TakeDamage(10);` | 안 불림 |
| `enemy ?? boss` | **`enemy`** (본체 없는 껍데기를 골랐다) |
| `enemy != null ? enemy : boss` | `boss` |

같은 적인데 `==`와 `!=`는 "죽었다"고 답하고, `is` `?.` `??`는 "살아 있다"고 답했다. 왜 이렇게 갈리는지가 이 노트의 중심이다.

## 3. 왜 답이 갈리나 — Unity가 바꾼 건 `==` `!=`뿐

Unity는 `UnityEngine.Object` 클래스 안에서 `==`와 `!=`를 **연산자 오버로딩**으로 바꿔 뒀다. Unity가 공개한 6000.0 소스 [UnityEngineObject.bindings.cs](https://github.com/Unity-Technologies/UnityCsReference/blob/6000.0/Runtime/Export/Scripting/UnityEngineObject.bindings.cs)에 이렇게 있다.

```csharp
public static bool operator==(Object x, Object y) { return CompareBaseObjects(x, y); }
public static bool operator!=(Object x, Object y) { return !CompareBaseObjects(x, y); }

public static implicit operator bool(Object exists) { return !CompareBaseObjects(exists, null); }   // if (enemy) 도 같은 검사
```

`CompareBaseObjects`는 한쪽이 null이면 [두 세계 노트](two-worlds.md#3-unity-오브젝트-하나--껍데기--본체)에서 본 `IsNativeObjectAlive`를 불러 **본체 주소가 아직 있는지**를 본다. 그래서 껍데기는 있어도 본체가 지워졌으면 `enemy == null`이 `true`가 된다 (엔진 표준. Unity 블로그 [Custom == operator, should we keep it?](https://unity.com/blog/engine-platform/custom-operator-should-we-keep-it)에서도 이 동작을 직접 설명한다).

그럼 `?.`와 `??`는 왜 안 바꿨나. 복기에서는 "정의되어 있지 않다"고만 말했는데, 정확히는 **Unity가 바꾸고 싶어도 바꿀 수 없다.** C# 언어가 이 연산자들의 오버로딩을 허락하지 않는다 ([Microsoft 문서: Operator overloading](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/operator-overloading)의 "오버로딩할 수 없는 연산자" 표에 `x?.y`, `x ?? y`, `is`가 있다).

| 연산자 | 오버로딩 | 그래서 무엇을 묻나 | 다음 프레임의 죽은 적 |
|---|---|---|---|
| `==`, `!=`, `if (enemy)` | 가능 → Unity가 바꿔 둠 | C++ 본체가 살아 있나 | "죽었다" |
| `?.`, `??`, `is null` | **C#이 허락하지 않음** | C# 변수가 정말 아무것도 안 가리키나 (껍데기가 있나) | "살아 있다" |

`?.` `??` `is`가 틀린 답을 내는 게 아니다. 자기가 묻는 질문("껍데기가 있나")에는 정확히 답한다. **묻는 대상이 본체가 아니라 껍데기**라서 우리가 원하는 답이 아닐 뿐이다.

## 4. 껍데기에 함수를 불러도 터지지 않는다 — 그래서 더 위험하다

복기에서 이렇게 물었다. "`enemy`가 완전히 사라졌다면, 사라진 메모리 주소에 그대로 접근해서 함수를 부르는 건데 메모리가 터지지 않나?"

터지지 않는다. `enemy`가 가리키는 C# 껍데기는 **지워진 메모리가 아니기 때문이다.** `enemy` 필드가 붙잡고 있어서 GC가 못 치운, 멀쩡히 살아 있는 C# 메모리다. 09 실습의 `NullTestEnemy.TakeDamage` 세 줄로 보면 이렇다.

| `TakeDamage` 안의 줄 | 사는 곳 | 다음 프레임 결과 |
|---|---|---|
| `_hp -= damage;` | 겉몸 (C# 껍데기의 필드) | 정상으로 깎임 (60 → 50) |
| `Debug.Log($"... {_hp}");` | C# 쪽 함수 | 정상으로 찍힘 |
| `transform.position += Vector3.up * 0.1f;` | 심장 (C++ 본체의 Transform) | `MissingReferenceException` |

본체로 가야 하는 줄도 지워진 C++ 주소를 그냥 건드리지 않는다. Unity가 본체 주소가 있는지 먼저 확인하고, 없으면 "이미 Destroy된 오브젝트에 접근하려 한다"는 `MissingReferenceException`을 던진다 (엔진 표준. 실습 Console에 찍힌 메시지 그대로). 그래서 크래시가 아니라 C# 예외로 끝난다.

위험한 쪽은 오히려 **에러 없이 성공하는 줄**이다. 적이 죽으면 100골드를 주는 코드로 보면 이렇다.

```csharp
public void TakeDamage(int damage)
{
    _hp -= damage;          // 겉몸의 필드 → 죽은 뒤에도 성공
    if (_hp <= 0)
    {
        Die();
    }
}

private void Die()
{
    _playerWallet.AddGold(100);   // C# 쪽 일 → 죽은 뒤에도 성공
    Destroy(gameObject);           // gameObject는 본체에게 물어야 함 → 여기서 MissingReferenceException
}
```

다음 프레임에 `enemy?.TakeDamage(10)`이 불리면 이렇게 흘러간다.

| 순서 | 일어나는 일 | 결과 |
|---|---|---|
| 1 | `?.`가 껍데기를 보고 통과 | `TakeDamage` 불림 |
| 2 | `_hp`가 0에서 -10이 됨 | 에러 없음 |
| 3 | `_hp <= 0`이라 `Die()` | 에러 없음 |
| 4 | `AddGold(100)` | **100골드가 또 들어옴** |
| 5 | `Destroy(gameObject)`에서 `gameObject`를 읽음 | 여기서야 예외. 골드는 이미 들어갔다 |

예외가 나는 건 맨 끝이고, 그 전에 C# 쪽 일은 다 끝나 있다. 죽은 적을 때릴 때마다 골드를 또 받을 수 있다.

## 5. 같은 프레임에는 `!=`도 통과한다 — null 체크는 생존 체크가 아니다

그럼 `!=`로만 쓰면 안전한가. 아니다. 09 실습에서 `Destroy(enemy.gameObject)` **바로 뒤, 같은 프레임**에 물었을 때는 `if (enemy != null)`도 통과해서 `TakeDamage`가 불렸다. `Destroy`는 현재 Update 루프가 끝난 뒤에 본체를 지우니 ([Unity 문서: Object.Destroy](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/object/destroy)), 같은 프레임에는 Unity의 `!=`도 "본체가 있다"고 정직하게 답한다.

실전에서는 한 프레임에 공격 두 개가 같은 적을 때릴 때 터진다. 4절의 100골드 코드로 보면 이렇다.

| 순서 (같은 프레임) | 일어나는 일 | 결과 |
|---|---|---|
| 1 | 첫 공격: `TakeDamage` → `_hp`가 0 → `Die()` | 100골드, `Destroy` 예약 |
| 2 | 두 번째 공격: `if (enemy != null)` | **통과** (본체가 아직 있음) |
| 3 | 두 번째 공격: `TakeDamage` → `_hp`가 -10 → `Die()` | **100골드가 또 들어옴**. 이번엔 본체가 있어서 예외도 없다 |

`!=`는 "본체가 있나"를 묻는 질문이지 "이 적이 살아 있나"를 묻는 질문이 아니다. 게임 규칙상 죽었는지는 **게임 상태로** 따로 들고 있어야 한다.

```csharp
private bool _isDead;

public void TakeDamage(int damage)
{
    if (_isDead)
    {
        return;              // 이미 죽은 적은 다시 맞지 않는다
    }

    _hp -= damage;
    if (_hp <= 0)
    {
        Die();
    }
}

private void Die()
{
    _isDead = true;          // Destroy보다 먼저. 같은 프레임의 두 번째 공격도 여기서 막힌다
    _playerWallet.AddGold(100);
    Destroy(gameObject);
}
```

`_isDead`는 겉몸(C# 껍데기)의 필드라서 본체가 지워진 다음 프레임에도 그대로 `true`로 남아 있다. 그래서 다음 프레임의 `?.` 호출도 이 한 줄에서 막힌다.

## 6. 인터페이스 변수 — 어느 `!=`를 쓸지는 변수 타입이 정한다

다음 프레임에 적을 `IDamageable` 인터페이스 타입 변수로 들고 있다면 어떨까.

```csharp
IDamageable target;   // Destroy 전에 enemy를 넣어 둠

if (target != null)   // 다음 프레임
{
    target.TakeDamage(10);
}
```

**통과한다.** 복기 때 가장 이해가 안 갔던 곳이다. 먼저 규칙 하나: 오버로딩이 여러 개 있을 때 어느 것을 부를지는 **실행 중이 아니라 컴파일할 때, 변수의 타입을 보고** 정한다 (C# 언어 표준). 메서드 오버로딩으로 보면 이렇다.

```csharp
void Print(object value) { Debug.Log("object 버전"); }
void Print(string value) { Debug.Log("string 버전"); }

string text = "hi";
object boxedText = text;   // 같은 문자열을 object 타입 변수에 넣음

Print(text);       // "string 버전"
Print(boxedText);  // "object 버전" — 안에 든 건 같은 "hi"인데
```

컴파일은 저장할 때 일어난다 ([C# 코드가 실행되기까지](csharp-execution.md)). 그때 컴파일러가 아는 건 "`boxedText`는 `object` 타입 변수다"뿐이고, 안에 실제로 무엇이 들어 있는지는 모른다.

`!=`도 똑같다. 컴파일러는 `a != b`를 보면 **변수 타입의 클래스와 그 부모들**에서 `!=` 정의를 찾는다. Unity의 `!=`는 3절에서 본 대로 `UnityEngine.Object` 클래스 안에만 있다.

| 코드 | 변수 타입 | 컴파일러가 `!=`를 찾아보는 곳 | 쓰이는 `!=` | 다음 프레임의 죽은 적 |
|---|---|---|---|---|
| `enemy != null` | `Enemy` | `Enemy` → `MonoBehaviour` → `Behaviour` → `Component` → **`UnityEngine.Object`** | Unity 버전 (본체 확인) | 막힘 |
| `unityObject != null` | `UnityEngine.Object` | `UnityEngine.Object` | Unity 버전 (본체 확인) | 막힘 |
| `target != null` | `IDamageable` | `IDamageable` (`!=` 정의 없음) | **C# 기본** (껍데기만) | 통과 |

설명을 듣고 이렇게 되물었다. "인터페이스는 애초에 (클래스를) 상속받을 수 없잖아?" 그게 이유의 바닥이다. 인터페이스는 다른 인터페이스는 상속할 수 있지만 **클래스는 상속할 수 없다** (C# 언어 표준). `UnityEngine.Object`는 클래스이니, 어떤 인터페이스도 그 자식이 될 수 없다. 그래서 `IDamageable`에서 출발하면 Unity의 `!=`까지 가는 길이 아예 없고, C# 기본 `!=`가 쓰인다. 결과만 보면 `?.`처럼 껍데기만 검사하지만, 이유는 다르다. `?.`는 C#이 오버로딩을 허락하지 않아서이고, 인터페이스 변수의 `!=`는 Unity의 `!=`를 **찾아갈 수 없어서**다.

인터페이스 변수로 들고 있을 때 본체까지 확인하려면, `UnityEngine.Object` 타입 변수로 옮겨 담은 뒤 물으면 된다.

```csharp
public static bool IsAlive(IDamageable target)
{
    if (target is UnityEngine.Object unityObject)   // 껍데기가 있고, Unity 오브젝트라면
    {
        return unityObject != null;                 // 변수 타입이 UnityEngine.Object → Unity의 != → 본체 확인
    }

    return target != null;                          // Unity 오브젝트가 아닌 보통 C# 객체
}
```

인터페이스 변수의 동작은 09 실습에서 재지 않았다. 위 설명은 C# 언어 표준과 Unity 소스를 근거로 한 것이다.

## 7. `??`로 고르면 죽은 적이 골라진다

```csharp
NullTestEnemy target = enemy ?? boss;   // enemy는 Destroy됨, boss는 살아 있음
```

복기 답은 "`enemy`가 null이면 `boss`, 아니면 `enemy`"였다. `??` 규칙으로는 맞다. 그런데 `??`가 보는 건 껍데기이고, 죽은 적도 껍데기는 있다. 그래서 **죽은 `enemy`가 골라진다** (09 실습 값: `enemy`, "본체 없는 껍데기를 골랐다"). 이 `target`에 공격을 넣으면 4절의 100골드 흐름으로 이어진다.

`boss`가 골라지게 하려면 Unity의 `!=`로 직접 고른다. 09 실습에서 이 줄은 `boss`를 골랐다.

```csharp
NullTestEnemy target = enemy != null ? enemy : boss;
```

## 정리

처음(2026-12-08) 설명은 이랬다.

> Destroy를 해도 GC Collect가 되어야 사라지니, null 체크를 안심하면 안 된다.

복기에서는 껍데기와 본체, `==` `!=`의 연산자 오버로딩까지 꺼냈다. 빈 곳은 다섯 군데였다. 껍데기가 언제 치워지는지, `?.` `??`를 왜 못 바꾸는지, 껍데기에 함수를 불러도 왜 안 터지는지, 같은 프레임 `!=` 통과가 무슨 버그가 되는지, 인터페이스 변수와 `??`에 같은 원리를 적용하는 것. 채워서 다시 쓰면 이렇다.

> Unity 오브젝트는 C# 껍데기와 C++ 본체로 나뉩니다. `Destroy`는 현재 Update 루프가 끝난 뒤 본체만 지우고, 껍데기는 변수가 붙잡고 있는 한 GC도 치우지 않습니다. Unity는 `==`와 `!=`를 오버로딩해서 본체가 있는지 묻게 했지만, `?.` `??` `is`는 C#이 오버로딩을 허락하지 않아서 껍데기만 봅니다. 그래서 `?.`는 죽은 적을 통과시키고, 껍데기의 필드를 만지는 코드는 에러 없이 돌아서 보상이 두 번 나가는 식의 버그가 됩니다. 인터페이스 타입 변수로 들고 있으면 `!=`도 껍데기만 봅니다. 그리고 같은 프레임에는 본체가 아직 있어서 `!=`도 통과하니, 죽었는지는 `_isDead` 같은 게임 상태로 따로 확인합니다.

1. `Destroy`는 심장(C++ 본체)만 비운다. 내가 짠 필드(`_hp`, `_isDead`)는 겉몸(C# 껍데기)에 그대로 남고, 변수가 붙잡고 있는 한 GC도 못 치운다
2. Unity가 바꿔 둔 `==` `!=` `if (enemy)`만 본체를 묻는다. `?.` `??` `is`는 C#이 오버로딩을 허락하지 않아서 껍데기만 묻는다
3. 껍데기는 살아 있는 C# 메모리라서 함수가 에러 없이 돈다. 본체가 필요한 줄(`transform`, `gameObject`)에서야 `MissingReferenceException`. 그 전에 보상 같은 C# 쪽 일은 이미 끝나 있다
4. 같은 프레임에는 `!=`도 통과한다. null 체크는 생존 체크가 아니다 → `_isDead`
5. 어느 `!=`를 쓸지는 변수 타입이 정한다. 인터페이스는 `UnityEngine.Object`의 자식이 될 수 없어서 인터페이스 변수의 `!=`는 껍데기만 본다
6. `enemy ?? boss`는 죽은 `enemy`를 고른다 → `enemy != null ? enemy : boss`

## 더 보기

- [Unity 오브젝트는 둘이다 — C# 세계와 C++ 세계](two-worlds.md) — 껍데기와 본체, `m_CachedPtr`, `IsNativeObjectAlive`, 누가 치우나
- [C# 코드가 실행되기까지 — 컴파일은 두 번, JIT와 AOT](csharp-execution.md) — "컴파일할 때 변수 타입으로 고른다"의 그 컴파일
- [UnityCsReference 6000.0 / UnityEngineObject.bindings.cs](https://github.com/Unity-Technologies/UnityCsReference/blob/6000.0/Runtime/Export/Scripting/UnityEngineObject.bindings.cs) — `operator==`, `operator!=`, `implicit operator bool`, `CompareBaseObjects`
- [Unity 블로그: Custom == operator, should we keep it? (2014)](https://unity.com/blog/engine-platform/custom-operator-should-we-keep-it) — Unity가 `==`를 바꿔 둔 이유와 그 문제를 Unity 스스로 설명한 글
- [Microsoft 문서: Operator overloading](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/operator-overloading) — 오버로딩할 수 있는 연산자와 없는 연산자 표
- Unity 문서 (6000.0): [Object.Destroy](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/object/destroy)
