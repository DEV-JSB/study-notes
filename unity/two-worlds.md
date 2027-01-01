# Unity 오브젝트는 둘이다 — C# 세계와 C++ 세계

> Unity · 엔진 구조 · 2026-12-08 — 직접 눌러 보는 그림은 [two-worlds.html](two-worlds.html)
>
> 실습 원본: [unity-study / 09.UnityNull](https://github.com/DEV-JSB/unity-study/tree/main/Assets/Chapter/09.UnityNull)
>
> C# 코드가 IL과 JIT를 거쳐 실행되는 이야기는 따로 나눴다: [C# 코드가 실행되기까지 — 컴파일은 두 번, JIT와 AOT](csharp-execution.md)

## 발단

나만의 C# 컨벤션 중에 "Unity 오브젝트에는 `?.`를 쓰지 않는다"가 있다. 이유를 물으면 "Unity의 null은 null이 아니라서"까지만 말할 수 있었다. 오늘 그 이유를 빈손으로 꺼내 보니 이렇게 설명했다.

> Destroy를 하면 완전히 Destroy가 된 게 아니다. 사라지려면 GC Collect가 되어야 하기 때문에, MonoBehaviour를 상속받은 오브젝트는 null 체크를 안심해서는 안 된다.

게임 장면으로 옮기면 이렇다. 적이 죽어서 `Destroy(enemy.gameObject)`를 불렀다. 다음 프레임에 다른 스크립트가 `enemy?.TakeDamage(10)`을 부른다. `?.`가 걸러 줄 거라 믿었지만 `TakeDamage`는 불렸고, 죽은 적의 체력이 깎였고, `transform`을 만지는 줄에서 `MissingReferenceException`이 났다.

왜 그런지 파 내려가 보니 null 이야기보다 아래에 **Unity가 두 언어, 두 세계로 나뉘어 돈다**는 구조가 있었다. 이 노트는 그 바닥을 정리한다. `?.`와 `==`가 왜 다르게 답하는지는 이 구조 위에서 [Unity null 노트](unity-null.md)로 이어진다.

**한 줄 결론: Unity 오브젝트 하나는 C# 세계의 껍데기와 C++ 세계의 본체, 두 개로 나뉘어 있다. 껍데기는 런타임의 GC가, 본체는 엔진의 `Destroy`가 따로 치운다. 그래서 한쪽만 남는 상태가 생긴다.**

## 1. 두 세계 — 엔진은 C++, 스크립트는 C#

Unity 엔진 자체는 C++로 만들어져 있고, 우리는 C#으로 스크립트를 짠다 (엔진 표준. Unity가 공개한 C# 소스에서도 `Transform` class가 C++ 헤더 `Runtime/Transform/Transform.h`와 이어져 있는 게 보인다. 아래 [2. 플레이 중 두 세계는 어떻게 같이 돌아가나](#2-플레이-중-두-세계는-어떻게-같이-돌아가나--서로-부른다)). 둘은 사는 곳도, 치우는 사람도 다르다.

| | C# 세계 (managed) | C++ 세계 (native) |
|---|---|---|
| 무엇이 사나 | 우리 스크립트. `NullTestEnemy`의 `_hp` 같은 필드 | 엔진. Transform, 렌더러, 물리, 콜라이더 |
| 메모리 | 관리 힙 (managed heap) | 네이티브 메모리 |
| 누가 치우나 | 런타임의 GC. 아무 변수도 가리키지 않을 때만 | 엔진. `Destroy`를 부르거나 씬을 내릴 때 |

"managed(관리되는)"라는 이름은 **런타임이 메모리를 관리해 주는 세계**라는 뜻이다. 런타임은 우리 C# 코드가 돌아가도록 옆에서 같이 실행되는 프로그램이고, 에디터에서는 Mono가 그 런타임이다. 자세한 건 [C# 코드가 실행되기까지](csharp-execution.md)의 "6. 런타임"에 있다.

처음에는 이 세계를 "Mono의 세계"라고 불렀다. 그런데 Mono가 아예 없는 IL2CPP 빌드에도 GC는 있어서 이 구분이 그대로 남는다. 그래서 "C# 세계"가 맞는 이름이다.

## 2. 플레이 중 두 세계는 어떻게 같이 돌아가나 — 서로 부른다

처음 설명에서 "JIT 같은 걸로 연결되어서 Update가 돌아간다"고 했다. 단계를 나눠 보니 JIT와 연결은 다른 일이었다.

| 일 | 무엇을 하나 | 언제 일어나나 |
|---|---|---|
| JIT (Mono) · AOT (IL2CPP) | C# 코드를 CPU가 실행할 수 있는 기계어로 만든다. **준비** ([C# 코드가 실행되기까지](csharp-execution.md)) | Mono: 함수마다 처음 실행될 때 한 번 / IL2CPP: 빌드할 때 |
| 서로 부르기 | 엔진(C++)이 C# 함수를 부르고, C#이 엔진 함수를 부른다. **실제로 게임이 움직이는 일** | 플레이 내내 매 프레임 |

플레이 중에 두 세계는 이렇게 같이 돈다 (엔진 표준).

- **엔진(C++)이 매 프레임 `Update`를 부른다.** 엔진은 한 프레임을 돌다가 스크립트 차례가 오면, 씬에 있는 MonoBehaviour마다 `Update`를 부른다. 우리가 `Update`를 직접 부르는 일은 없다
- **C#은 `extern`으로 선언된 엔진 함수를 부른다.** `Update` 안에서 `transform.position`을 읽거나 쓰면, C#에는 본문이 없고 C++ 엔진 함수로 넘어간다. 위치 값이 C++ 세계의 Transform에 있기 때문이다

적이 매 프레임 위로 조금씩 올라가는 코드 한 줄로 보면 이렇다.

```csharp
void Update()
{
    transform.position += Vector3.up * 0.1f;
}
```

| 순서 | 일어나는 일 | 누가 누구를 부르나 |
|---|---|---|
| 1 | 엔진이 프레임을 돌다가 적의 `Update`를 부른다 | C++ → C# |
| 2 | `transform.position`을 읽는다. 엔진이 지금 위치를 돌려준다 | C# → C++ |
| 3 | C#에서 `Vector3.up * 0.1f`를 더한다 | C# 안에서만 |
| 4 | 더한 값을 `transform.position`에 쓴다. 엔진이 Transform의 위치를 바꾼다 | C# → C++ |
| 5 | `Update`가 끝나면 엔진으로 돌아가고, 엔진이 바뀐 위치로 화면을 그린다 | 돌아간다 (C#에서 엔진으로) |

`Update`를 부르고 위치를 읽고 쓰는 이 다섯 단계 어디에도 JIT는 없다. Mono라면 1번에서 `Update`가 처음 불릴 때 한 번 기계어로 바뀌고, 다음 프레임부터는 바꿔 둔 기계어를 그대로 부른다. IL2CPP 빌드에는 JIT가 아예 없는데도 다섯 단계는 똑같다. 정리하면 **준비는 JIT·AOT가 하고, 게임을 움직이는 건 두 세계가 서로 부르는 일**이다.

C# → C++ 방향은 Unity가 공개한 C# 쪽 소스(UnityCsReference)에서 볼 수 있다. Unity 6000.0의 [Transform.bindings.cs](https://github.com/Unity-Technologies/UnityCsReference/blob/6000.0/Runtime/Transform/ScriptBindings/Transform.bindings.cs)에서 `position`은 이렇게 선언돼 있다.

```csharp
[NativeHeader("Runtime/Transform/Transform.h")]   // class 위에 붙은 표시: C++ 헤더와 이어진다
// ...
public extern Vector3 position { get; set; }      // extern: 본문이 C#에 없다
```

`extern`은 "본문이 여기 없고 밖에 있다"는 C# 표시다 (C# 언어 표준). `position`을 읽으면 C# 본문 없이 C++ 엔진 쪽 함수로 넘어간다.

## 3. Unity 오브젝트 하나 = 껍데기 + 본체

`GameObject`, `MonoBehaviour`처럼 `UnityEngine.Object`를 상속하는 것은 **두 세계에 하나씩, 둘로** 존재한다.

| | C# 껍데기 | C++ 본체 |
|---|---|---|
| 사는 곳 | 관리 힙 | 네이티브 메모리 |
| 들고 있는 것 | 우리 필드(`_hp`) + **본체의 주소(`m_CachedPtr`)** | Transform, 렌더러 같은 엔진 데이터 |
| 우리 변수 `enemy`가 가리키는 것 | 이것 | 직접 가리키지 않는다. 껍데기가 들고 있는 주소로 찾아간다 |

`m_CachedPtr`는 Unity 6000.0 소스 [UnityEngineObject.bindings.cs](https://github.com/Unity-Technologies/UnityCsReference/blob/6000.0/Runtime/Export/Scripting/UnityEngineObject.bindings.cs)에 `IntPtr m_CachedPtr;`로 선언된 필드다. 같은 파일에서 "본체가 살아 있나"를 판단하는 `IsNativeObjectAlive`도 맨 먼저 이 값이 0이 아닌지를 본다.

```csharp
static bool IsNativeObjectAlive(UnityEngine.Object o)
{
    if (o.GetCachedPtr() != IntPtr.Zero)   // 본체 주소가 있으면 살아 있다
        return true;
    // ...
    if (o is MonoBehaviour || o is ScriptableObject)
        return false;                      // MonoBehaviour 는 주소가 없으면 바로 "죽음"
    // ...
}
```

필드 이름은 버전마다 다를 수 있다. 최신 소스(6000.5)에서는 `m_EntityId`라는 값으로 본체를 찾도록 바뀌고 있다. "껍데기가 본체를 찾아가는 값을 들고 있다"는 구조는 같다.

### 누가 만드나 — 엔진에게 부탁해야 본체가 생긴다

| 만드는 코드 | C# 껍데기 | C++ 본체 | 이유 |
|---|---|---|---|
| `new GameObject("Enemy")` | 생김 | 생김 | `GameObject`의 생성자가 안에서 엔진에게 "본체 하나 만들어 줘"라고 부탁한다 |
| `enemyObject.AddComponent<NullTestEnemy>()` | 생김 | 생김 | `AddComponent`가 엔진에게 부탁한다 |
| `new NullTestEnemy()` | 생김 | **안 생김** | `new`는 순수 C# 문법이라 엔진이 모른다 |

`new GameObject()`도 `new`인데 본체가 생기는 걸 보면, 차이는 `new`가 아니라 **생성자 안에서 엔진에게 부탁하느냐**다. Unity 6000.0 소스 [GameObject.bindings.cs](https://github.com/Unity-Technologies/UnityCsReference/blob/6000.0/Runtime/Export/Scripting/GameObject.bindings.cs)의 생성자는 `Internal_CreateGameObject(this, name);` 한 줄로 C++ 쪽에 본체를 만든다.

MonoBehaviour를 `new`로 만들면 그런 부탁이 없어서 본체 주소(`m_CachedPtr`)가 0이다. 그래서 `IsNativeObjectAlive`(본체 주소가 0이면 MonoBehaviour는 바로 `false`)가 "살아 있지 않다"를 돌려준다. 처음부터 껍데기만 있는 객체다. Unity는 이때 Console에 "MonoBehaviour는 `new`로 만들면 안 되고 `AddComponent()`로 붙여야 한다"는 경고도 띄운다 (커뮤니티 표준).

## 4. 누가 치우나 — 따로 치우니까 한쪽만 남는다

[1. 두 세계](#1-두-세계--엔진은-c-스크립트는-c)에서 본 대로, C# 껍데기는 런타임의 GC가 치우고(아무 변수도 가리키지 않을 때만), C++ 본체는 엔진이 `Destroy`로 지운다. 치우는 쪽이 다르니 **한쪽만 남는 상태**가 생긴다.

| 상태 | C# 껍데기 | C++ 본체 | 어떻게 생기나 |
|---|---|---|---|
| 정상 | 있음 | 있음 | `AddComponent`로 만든 직후 |
| Destroy 뒤 | **있음** | 지워짐 | `Destroy`는 본체만 지운다. 껍데기는 `enemy` 변수가 붙잡고 있다 |
| 처음부터 | 있음 | **없음** | `new NullTestEnemy()` |
| 둘 다 없음 | 없음 | 지워짐 | `Destroy` 뒤에 `enemy = null`로 놓아주고, GC가 돈 뒤 |

본체가 살아 있는 동안에는 변수가 하나도 없어도 GC가 껍데기를 치우지 않는다. 씬에 있는 스크립트는 대부분 아무 변수도 가리키지 않는데 `Update`가 계속 돌고 필드 값도 그대로다. 엔진이 껍데기를 붙잡고 있다는 뜻이다 (따져 본 것이고, 직접 재 보지는 않았다).

09 실습에서 Destroy 뒤 상태를 값으로 찍어 봤다. 적을 만들고, `Destroy(enemy.gameObject)`를 부르고, 같은 프레임과 다음 프레임에 `enemy?.TakeDamage(10)`을 불렀다. `TakeDamage`는 아래 세 줄이다.

```csharp
_hp -= damage;                                    // 껍데기의 필드
Debug.Log($"[NullTestEnemy] 남은 체력 {_hp}");      // 껍데기의 필드
transform.position += Vector3.up * 0.1f;          // 본체에게 물어봐야 하는 값
```

| 시점 | C# 껍데기 | C++ 본체 | `_hp` 줄 | `transform` 줄 |
|---|---|---|---|---|
| Destroy 바로 뒤 (같은 프레임) | 있음 | 아직 있음 | 성공 | 성공 |
| 다음 프레임 | 있음 | 지워짐 | **성공** (체력 60 → 50) | `MissingReferenceException` |

- 같은 프레임에는 본체가 아직 살아 있었다. Unity 문서도 실제 파괴는 "현재 Update 루프가 끝난 뒤"로 미뤄진다고 적는다 ([Unity 문서: Object.Destroy](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/object/destroy))
- 다음 프레임에는 껍데기만 남았다. 껍데기의 필드를 만지는 `_hp` 줄은 **에러 없이 성공했고**, 본체로 가야 하는 `transform` 줄만 예외가 났다. 실습 전에 세운 가설("`_hp` 줄은 괜찮고 `transform` 줄은 터진다")과 같았다
- 에러 없이 성공한 쪽이 더 위험하다. 죽은 적의 체력이 깎이고, 사망 처리가 한 번 더 돌면 보상이 두 번 나갈 수 있다

발단의 처음 설명 "사라지려면 GC Collect가 되어야 한다"는 반만 맞았다. GC는 **아무 변수도 가리키지 않는** 껍데기만 치운다. `enemy` 필드가 껍데기를 붙잡고 있으면 GC가 몇 번 돌아도 껍데기는 남는다.

이 "껍데기만 남은" 상태를 Unity가 `==`로 어떻게 다루는지, 그리고 `?.`가 왜 그걸 못 거르는지는 [Unity null 노트](unity-null.md)에서 다룬다.

## 정리

처음 설명은 이랬다.

> 유니티는 기본적으로 C++ 코드로 만들어진 엔진이고, 사용자가 C#으로 스크립트를 짜는 방식이다. 이 둘이 유기적으로 어떻게 동작하냐면, 컴파일하고 실행 단계에서 JIT(필요할 때마다 부분적으로만 제때제때 기계어로 변환)를 통해 로직이 서로 돌아갈 수 있게 한다. 그렇기 때문에 사실상 본체는 C++ 쪽에 있다고 보면 되고, 그걸 인지하는 게 중요하다.

맞은 곳은 엔진과 스크립트의 언어, JIT의 정의, 본체가 C++ 쪽에 있다는 것이었다. 빈 곳은 두 군데였다. JIT(실행 준비)와 두 세계의 호출 다리(연결)를 섞었고, "인지하는 게 중요하다"에서 멈춰 **무엇이 생기는지**를 말하지 못했다. 채워서 다시 쓰면 이렇다.

> Unity는 C++로 만든 엔진이고, 사용자는 C#으로 스크립트를 짭니다. C# 코드는 IL로 컴파일된 뒤 JIT나 AOT로 기계어가 되는데, 이건 실행 준비일 뿐이고 플레이 중에는 두 세계가 서로를 부르며 돌아갑니다. 엔진(C++)이 매 프레임 Update를 부르고, C#은 extern으로 선언된 엔진 함수(transform.position 같은)를 부릅니다. 그리고 GameObject나 MonoBehaviour 같은 Unity 오브젝트는 C# 껍데기와 C++ 본체 두 개로 나뉘어 있고, 껍데기는 GC가, 본체는 Destroy가 치웁니다. 그래서 Destroy 뒤에도 껍데기만 남는 상태가 생깁니다.

1. Unity 엔진은 C++, 스크립트는 C#. 두 세계는 메모리도 치우는 쪽도 다르다
2. 플레이 중에는 두 세계가 서로 부르며 돈다. 엔진(C++)이 매 프레임 `Update`를 부르고, C#은 `extern`으로 선언된 엔진 함수(`transform.position`)를 부른다. JIT는 이 연결이 아니라 실행 준비다 ([C# 코드가 실행되기까지](csharp-execution.md))
3. Unity 오브젝트 하나 = C# 껍데기 + C++ 본체. 본체는 엔진에게 부탁해야 생긴다
4. 껍데기는 GC, 본체는 `Destroy`가 따로 치운다. `Destroy`는 현재 Update 루프가 끝난 뒤 본체만 지우고, 껍데기는 가리키는 변수가 있는 한 GC도 못 치운다. 그래서 껍데기만 남는 상태가 생긴다

## 더 보기

- [C# 코드가 실행되기까지 — 컴파일은 두 번, JIT와 AOT](csharp-execution.md) — C# → IL → 기계어, JIT와 AOT, 저장하면 기계어를 전부 버리는 이유, 에디터는 항상 Mono JIT
- [Transform (예전에 정리한 노트, Notion)](https://debonair-legend-0a9.notion.site/Transform-d14c77b4916747958090cc7972a88077) — 이 노트에서 C++ 본체와 이어진 예로 든 `Transform`을 따로 정리했던 것
- [UnityCsReference 6000.0](https://github.com/Unity-Technologies/UnityCsReference/tree/6000.0) — Unity가 공개한 C# 쪽 소스. 이 노트에서 본 파일: `UnityEngineObject.bindings.cs`(`m_CachedPtr`, `IsNativeObjectAlive`), `Transform.bindings.cs`(`extern position`), `GameObject.bindings.cs`(`Internal_CreateGameObject`)
- Unity 문서 (6000.0): [Object.Destroy](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/object/destroy)
