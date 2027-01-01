# 유니크 하나 = 표의 줄 하나 — 사건 · 조건 · 효과(ECA)로 쪼개고 SO 표에서 조립하기

> Unity · C# 설계 · 2026-11-30 — 직접 눌러 보는 그림은 [unique-mod-eca.html](unique-mod-eca.html)
>
> 앞 노트: [유니크가 늘 때마다 if가 쌓인다 — Observer 구독으로 옮기기](unique-mod-observer.md) · [피해는 어디로 들어오나 — 중재자와 HealthController](damage-mediator.md)
>
> 실습 원본: [unity-study / 08.SkillFeatureRefactor](https://github.com/DEV-JSB/unity-study/tree/main/Assets/Chapter/08.SkillFeatureRefactor)

## 발단

앞의 두 노트에서 장비 특수 효과(유니크 모드)를 `if` 분기에서 Observer 구독으로 옮기고, 피해가 지나가는 길을 중재자(`DamageCalculator`) 한 곳으로 모았다. 그 단계의 모양은 **유니크 하나 = class 하나**였다.

유니크 셋을 class 셋으로 짜 보니, 각 class 안에 "언제 반응하나", "발동해도 되나", "무엇을 하나"가 한 덩어리로 들어 있었다. 유니크가 늘면 비슷한 판단을 class마다 다시 짜게 된다. 숫자(5번째, 10%)도 코드 안에 있었다.

예를 들어 기획에서 "다섯 번째 평타 치명타를 세 번째로 바꿔 보자"고 하면, 바꾸기 전에는 코드를 열어 숫자를 고치고 다시 빌드해야 했다. 바꾼 뒤에는 미리 만들어 둔 칸(사건 · 조건 · 효과 조각)을 골라 끼우고, 숫자는 표에 적는다. 5를 3으로 바꾸는 건 표의 숫자 하나를 고치면 끝난다.

이 노트는 유니크를 세 조각으로 쪼개고, 조각을 조립하는 범용 class 하나와 조립 설계도인 SO 표로 바꾼 기록이다.

**한 줄 결론: 유니크를 "언제(사건) / 발동해도 되나(조건) / 무엇을 하나(효과)" 세 조각으로 나누고, 범용 `UniqueMod`가 조각을 조립해 돌린다. 어떤 조각을 어떤 값으로 끼울지는 SO 표의 줄 하나에 적는다.**

## 1. 바꾸기 전 — 유니크 하나 = class 하나

치명상 버티기 class다. 스테이지당 한 번, 쓰러질 피해를 받으면 체력 1로 버틴다.

```csharp
public class SurviveLethalMod : UniqueModBase
{
    protected override void SubscribeEvents(Hero hero)   { hero.DamageApplying.Subscribe(OnDamageApplying); }
    protected override void UnsubscribeEvents(Hero hero) { hero.DamageApplying.Unsubscribe(OnDamageApplying); }

    private void OnDamageApplying(DamageContext context)
    {
        int activateHistory = UniqueModHandler.GetActivateHistory(_ownerHero.HeroKey, EUniqueType.SurviveLethalOncePerStage);
        if (activateHistory <= 0)
        {
            if (_ownerHero.CurrentHp - context.Damage <= 0)
            {
                context.Damage = _ownerHero.CurrentHp - 1f;
                UniqueModHandler.RegisterActivateHistory(_ownerHero.HeroKey, EUniqueType.SurviveLethalOncePerStage, 1);
            }
        }
    }
}
```

| 줄 | 사실 하는 일 |
|---|---|
| `DamageApplying` 구독 | **언제**: 피해가 체력에 적용되기 직전 |
| `activateHistory <= 0` | **발동해도 되나 ①**: 이번 스테이지에 아직 안 썼나 |
| `CurrentHp - Damage <= 0` | **발동해도 되나 ②**: 이 피해로 쓰러지나 |
| `Damage = CurrentHp - 1` | **무엇을 하나**: 체력 1이 남도록 피해를 고친다 |
| `RegisterActivateHistory` | 썼다고 적기 |

다른 두 유니크(다섯 번째 평타 치명타, 받는 피해 10% 감소)도 같은 모양이었다. 만드는 곳은 유니크마다 `case` 하나였다.

```csharp
case EUniqueType.EveryFifthBaseAttackCritical:
    uniqueMod = new EveryNthBaseAttackCriticalMod(5);
    break;
```

| 문제 | 예 |
|---|---|
| 같은 판단을 class마다 다시 짠다 | "스테이지당 한 번"이 필요한 유니크가 생길 때마다 `GetActivateHistory` 비교를 또 쓴다 |
| 사건이 class에 박혀 있다 | 같은 효과를 다른 사건에 걸고 싶으면 class를 새로 만든다 |
| 숫자와 조합이 코드에 있다 | 5를 3으로 바꾸려면 코드를 고치고 다시 빌드한다 |
| 구독 · 해제 코드가 반복된다 | class마다 `SubscribeEvents` / `UnsubscribeEvents` 한 쌍 |

## 2. ECA — 세 조각으로 쪼갠다

사건 · 조건 · 효과(ECA, Event-Condition-Action)는 "어떤 일이 생기면, 조건이 맞을 때, 동작을 한다"는 규칙 모양이다. 데이터베이스의 능동 규칙(active rule)에서 쓰던 이름이고, 게임에서는 워크래프트 3 맵 에디터의 트리거(이벤트 / 조건 / 동작)가 같은 모양이다.

함수 하나로 보면 세 조각이 어디에 있는지 바로 보인다.

```csharp
void OnTriggered(TriggerContext context)   // 사건 (Event): 언제 불리나
{
    if (condition1 && condition2)          // 조건 (Condition): 발동해도 되나
    {
        effect1();                         // 효과 (Action): 무엇을 하나
        effect2();
    }
}
```

바꾸기 전에는 유니크마다 이 함수를 통째로 짰다. 바꾼 뒤에는 **함수 틀은 하나만 두고, 괄호 안과 본문에 끼울 조각을 따로 만든다.**

유니크 셋을 쪼개면 이렇다.

| 유니크 | 사건 | 조건 | 효과 |
|---|---|---|---|
| 치명상 버티기 | `DamageApplying` (피해 적용 직전) | 이 피해로 쓰러진다 + 이번 스테이지 발동 횟수 < 1 | 체력 1이 남도록 피해를 고친다 |
| 다섯 번째 평타 치명타 | `BaseAttacking` (평타 피해 계산 전) | 평타 횟수가 5의 배수 | 치명타를 켠다 |
| 받는 피해 10% 감소 | `DamageModifying` (피해 값 고치는 중) | 없음 (항상 발동) | 감소 비율에 0.1을 더한다 |

> 그림: 바꾸기 전 class 셋과 바꾼 뒤 같은 틀 셋을 나란히 놓은 구조도 — [html 버전](unique-mod-eca.html)

### 쪼갤 때 정한 규칙

| 규칙 | 이유 |
|---|---|
| 효과가 아무것도 안 하고 끝날 수 있으면, 그 "만약"은 조건이다 | "쓰러질 피해일 때만 고친다"를 효과 안에 두면, 효과는 늘 실행됐다고 처리돼서 발동 횟수가 잘못 올라간다 |
| 조건은 **읽기만** 한다 | 조건 검사 중에 기록하면, 뒤 조건이 거짓이라 발동하지 않았는데도 횟수가 올라간다. 값을 묻는 일과 값을 바꾸는 일을 나누는 질의-명령 분리(Command-Query Separation)와 같은 원칙이다 (커뮤니티 표준) |
| 세는 건 주인이, 조건은 읽기만 | 평타 횟수는 `Hero`가, 발동 횟수는 조립기(`UniqueMod`)가 효과를 실행한 뒤에 센다. 조건은 그 값을 읽는다 |
| 세는 값은 사건을 알리기 **전에** 올린다 | 평타 횟수 조건이 그 값을 읽는다. 알린 뒤에 올리면 한 칸씩 밀린다 |
| 사건 이름의 `-ing` / `-ed` | 사건 이름은 현재진행형(`-ing`)이 일이 일어나기 전, 과거형(`-ed`)이 일어난 뒤를 뜻한다는 .NET 이름 규칙을 따랐다 (공식 문서). 그래서 `-ing` 사건에서는 구독자가 결과를 바꿀 수 있고, `-ed` 사건에서는 정해진 결과를 보기만 한다. 지금 유니크가 거는 사건은 모두 값을 바꾸므로 `-ing`이다 |

## 3. 조각과 조립기

조건과 효과는 interface 하나씩이다.

```csharp
public interface IUniqueCondition
{
    bool IsSatisfied(Hero hero, TriggerContext context);
}

public interface IUniqueEffect
{
    void Execute(Hero ownerHero, TriggerContext context);
}
```

| 조각 | 종류 | 생성자로 받는 값 |
|---|---|---|
| `LethalDamageCondition` | 조건 | 없음 |
| `EveryNthBaseAttackCondition` | 조건 | `int n` |
| `UniqueActivationCountBelowCondition` | 조건 | `int count`, `EUniqueType uniqueType` |
| `ForceCriticalEffect` | 효과 | 없음 |
| `LeaveHpEffect` | 효과 | `float leaveHp` |
| `AddDamageDecreaseRatioEffect` | 효과 | `float decreaseRatio` |

값을 어디로 받을지는 한 가지 규칙으로 정했다. **부를 때마다 달라지는 값은 메서드 매개변수, 한 번 정하면 안 바뀌는 값은 생성자.** 영웅과 사건 정보는 부를 때마다 다르니 `IsSatisfied` / `Execute`의 매개변수이고, 5와 0.1은 생성자다.

사건마다 넘어오는 정보가 다르다. 그래서 공통 부모 `TriggerContext`를 두고, 조각은 필요한 자식으로 바꿔 읽는다.

```csharp
public abstract class TriggerContext { }
public class DamageContext : TriggerContext { public float Damage; public bool IsCritical; public float DamageDecreaseRatio; ... }

// LethalDamageCondition
DamageContext damageContext = (DamageContext)context;   // 피해 사건이 아닌 곳에 붙이면 여기서 예외로 크게 터진다
return hero.CurrentHp - damageContext.Damage <= 0;
```

조립기 `UniqueMod`는 **어떤 유니크인지 모른다.** 받은 사건 종류를 구독하고, 사건이 오면 조건을 다 확인한 뒤 효과를 실행하고 기록한다.

```csharp
public class UniqueMod
{
    public UniqueMod(Hero hero, ETriggerType triggerType, IUniqueCondition[] condition, IUniqueEffect[] effect, EUniqueType uniqueType) { ... }

    public void Attach()   // ETriggerType 에 맞는 영웅의 사건을 구독 (Detach 는 같은 모양으로 해제)
    {
        switch (_triggerType)
        {
            case ETriggerType.DamageApplying:  _ownerHero.DamageApplying.Subscribe(OnTriggered);  break;
            case ETriggerType.DamageModifying: _ownerHero.DamageModifying.Subscribe(OnTriggered); break;
            case ETriggerType.BaseAttacking:   _ownerHero.BaseAttacking.Subscribe(OnTriggered);   break;
        }
    }

    private void OnTriggered(TriggerContext context)   // null 확인은 줄여서 옮김
    {
        foreach (var condition in _condition)
        {
            if (!condition.IsSatisfied(_ownerHero, context)) return;   // 하나라도 거짓이면 끝 (조건 없음 = 항상 통과)
        }

        foreach (var effect in _effect)
        {
            effect.Execute(_ownerHero, context);
        }

        UniqueModHandler.RegisterActivateHistory(_ownerHero.HeroKey, _uniqueType, 1);   // 기록은 조건이 아니라 여기서
    }
}
```

1절의 치명상 버티기 class에 있던 줄이 바꾼 뒤 각각 어디로 갔는지 정리하면 이렇다.

| 바꾸기 전 `SurviveLethalMod` 안의 줄 | 바꾼 뒤 가는 곳 |
|---|---|
| 사건 `hero.DamageApplying.Subscribe(...)` | 사건 종류 값 `ETriggerType.DamageApplying` (4절의 표에서는 사건 칸). 구독은 `UniqueMod.Attach`가 한다 |
| 조건 `if (activateHistory <= 0)` | 조건 조각 `UniqueActivationCountBelowCondition` (값 1) |
| 조건 `if (CurrentHp - Damage <= 0)` | 조건 조각 `LethalDamageCondition` |
| 효과 `Damage = CurrentHp - 1` | 효과 조각 `LeaveHpEffect` (값 1) |
| 기록 `RegisterActivateHistory(...)` | `UniqueMod.OnTriggered`의 마지막 줄. 모든 유니크가 같이 쓴다 |

그래서 치명상 버티기만의 코드는 이제 없다. 조각 셋과, 그 조각을 어떻게 끼울지 적은 표의 줄 하나(4절)가 그 자리를 대신한다.

## 4. SO 표에서 조립한다

조각이 생겼으니 남은 건 "어느 유니크에 어떤 조각을 어떤 값으로 끼우나"다. 이걸 코드의 `case` 대신 ScriptableObject 표에 적는다.

```csharp
[CreateAssetMenu(menuName = "SkillFeatureStudy/Unique Table")]
public class UniqueModTableSO : ScriptableObject
{
    public List<UniqueModRowData> Rows;
}

[Serializable]
public class UniqueModRowData
{
    public EUniqueType UniqueType;
    public ETriggerType TriggerType;
    public List<UniqueConditionEntry> ConditionEntries;   // { EConditionType ConditionType; UniqueParam Param; }
    public List<UniqueEffectEntry> EffectEntries;         // { EEffectType EffectType; UniqueParam Param; }
}

[Serializable]
public class UniqueParam
{
    public string Value;          // "5", "0.1"
    public EParamType ParamType;  // 이 글자를 무엇으로 읽나: IntType, FloatType, StringType, None
}
```

유니크 셋을 표에 적으면 이렇다.

| 유니크 | 사건 | 조건 (종류 / 값 / 읽는 법) | 효과 (종류 / 값 / 읽는 법) |
|---|---|---|---|
| 치명상 버티기 | DamageApplying | LethalDamage / `""` / None<br>UniqueActivationCountBelow / `"1"` / Int | LeaveHp / `"1"` / Float |
| 다섯 번째 평타 치명타 | BaseAttacking | EveryNthBaseAttack / `"5"` / Int | ForceCritical / `""` / None |
| 받는 피해 10% 감소 | DamageModifying | (없음) | AddDamageDecreaseRatio / `"0.1"` / Float |

### 표 모양을 이렇게 정한 이유

회사 프로젝트는 기획 엑셀 시트에서 데이터를 받았고, 유니크 · 조건 · 효과 표가 따로 있어 `int` 키로 서로를 찾아갔다. 값은 `string`이고 옆 칸에 읽는 법(`EParamType`)이 붙어 있었다.

| 회사 구조 | 생긴 이유 | 이 실습 |
|---|---|---|
| 표 셋을 `int` 키로 연결 | 엑셀 줄은 다른 시트의 줄을 직접 담을 수 없다 | SO 줄은 목록을 바로 담을 수 있어서, 조건 · 효과를 유니크 줄 안에 넣고 키를 뺐다 |
| 값은 `string` + `EParamType` | 엑셀 칸은 모두 글자라서 읽는 법 표시가 필요하다 | 그대로 따랐다. 같은 구조를 익히는 게 목표였다. 값 한 칸과 읽는 법은 늘 붙어 다니니 `UniqueParam` class 하나로 묶었다 |

### 문자열은 조립할 때 한 번만 푼다

`"5"`를 숫자로 바꾸는 건 장착할 때 한 번이다. 조각 안에는 처음부터 `int`, `float`만 들어간다. 그래서 바꾸기 전 단계에서 만든 조각 class들은 표가 생긴 뒤에도 한 줄도 바뀌지 않았고, 평타마다 문자열을 파싱하는 일도 없다.

`EParamType`에 할 일을 주려고, 읽을 때 두 가지를 대조한다.

| 실패 | 예 | 결과 |
|---|---|---|
| 표에 적힌 읽는 법과 코드가 원하는 타입이 다름 | 평타 횟수 조건(int가 필요)에 `"5"` / Float | `InvalidOperationException` |
| 글자가 적힌 읽는 법으로 안 읽힘 | `"five"` / Int | `FormatException` |

```csharp
public int ReadInt()
{
    if (ParamType != EParamType.IntType) throw new InvalidOperationException("ParamType not Int");
    if (!int.TryParse(Value, out int result)) throw new FormatException("Value not Int");
    return result;
}
```

잘못된 데이터는 조용히 기본값으로 넘기지 않고, 장착하는 순간 크게 터뜨린다.

### 팩토리 — 줄 하나 → UniqueMod 하나

표를 읽어 조각을 만드는 일은 상태 없는 static class 하나가 맡는다.

```csharp
public static class UniqueModFactory
{
    public static UniqueMod Create(Hero hero, UniqueModRowData uniqueModRow)
    {
        IUniqueCondition[] conditions = CreateConditions(uniqueModRow);
        IUniqueEffect[] effects = CreateEffects(uniqueModRow);
        return new UniqueMod(hero, uniqueModRow.TriggerType, conditions, effects, uniqueModRow.UniqueType);
    }

    private static IUniqueCondition CreateCondition(UniqueConditionEntry conditionEntry, EUniqueType uniqueType)
    {
        switch (conditionEntry.ConditionType)
        {
            case EConditionType.LethalDamage:               return new LethalDamageCondition();
            case EConditionType.EveryNthBaseAttack:         return new EveryNthBaseAttackCondition(conditionEntry.Param.ReadInt());
            case EConditionType.UniqueActivationCountBelow: return new UniqueActivationCountBelowCondition(conditionEntry.Param.ReadInt(), uniqueType);
            default: throw new ArgumentOutOfRangeException(...);   // case 를 깜빡하면 장착할 때 바로 알려 준다
        }
    }
    // CreateConditions / CreateEffects / CreateEffect 도 같은 모양
}
```

| 정한 것 | 이유 |
|---|---|
| 발동 횟수 조건의 유니크 종류는 표에 적지 않는다 | 조각을 만들 때 **어느 줄에서 만드는지** 이미 안다. 그 줄의 `UniqueType`을 넘긴다 |
| `case` 한 줄에 "이 조각은 어떤 타입의 값을 받나"를 손으로 적는다 | 이 대응은 누군가 한 번은 적어야 한다. 리플렉션(reflection)으로 없앨 수도 있지만, 그러면 생성자 매개변수가 틀려도 컴파일러가 못 잡는다. `ReadInt()` 호출이 곧 "코드는 Int를 원한다"는 선언이라 `EParamType` 대조도 이 줄에서 일어난다 |
| 팩토리를 장착 관리자(`UniqueModHandler`)와 나눴다 | 고칠 이유가 다르다. 관리자는 장착 규칙이 바뀔 때, 팩토리는 조건 · 효과 종류가 생길 때 고친다 |
| 표는 관리자가 들고 줄도 관리자가 찾는다 | 팩토리는 "줄을 넣으면 UniqueMod가 나온다"만 하는 상태 없는 함수로 남는다 |

장착은 다섯 줄이 됐다.

```csharp
public static void EquipUniqueMod(Hero hero, ulong itemUniqueId, EUniqueType uniqueType)
{
    UniqueModRowData uniqueModRow = FindUniqueModRow(uniqueType);   // 표에 줄이 없으면 예외
    UniqueMod uniqueMod = UniqueModFactory.Create(hero, uniqueModRow);   // 표 값이 잘못되면 예외
    uniqueMod.Attach();
    _heroEquippedUniqueMod.TryAdd(hero.HeroKey, new());
    _heroEquippedUniqueMod[hero.HeroKey].TryAdd(itemUniqueId, uniqueMod);
}
```

예외는 모두 `Attach` 전에 난다. 구독만 걸리고 기록은 안 된, 반쯤 장착된 유니크가 남지 않는다.

> 그림: 표의 줄(문자열)이 팩토리를 거쳐 실행 객체(숫자)가 되는 길과 실패 길 — [html 버전](unique-mod-eca.html)

## 5. 평타 순서 — 사건을 알린 뒤 한 번만 계산한다

조각으로 옮기는 중에 평타 피해 순서 문제가 드러났다.

**무엇 때문에.** 평타 피해를 만들 때 치명타 배율을 먼저 곱하고 `BaseAttacking`을 나중에 알리면, 다섯 번째 평타 치명타 유니크가 켠 `IsCritical`이 피해에 반영되지 않는다. 공격력 10으로 평타 10번(5번째 · 10번째 치명타)을 치면 대상의 남은 체력이 880이어야 하는데 900이 나왔다.

**어떤 방향으로.** 알린 뒤에 "다시 계산하는 함수"를 붙이는 대신, 피해 순서를 중재자 한 곳이 갖게 했다. `DamageCalculator.DealBaseAttack`이 피해 재료 만들기 → 공격자의 `BaseAttacking` 알림 → 치명타 배율 한 번 곱하기 → 대상 단계 순서를 맡는다. `Battle`은 "누가 누구를 언제 치나"와 공격 횟수 세기만 한다.

```csharp
// DamageCalculator
public static DamageContext DealBaseAttack(Hero attacker, Hero target)
{
    DamageContext damageContext = new DamageContext(attacker.AttackPower, false, true);   // 재료 (아직 결과가 아니다)
    attacker.BaseAttacking.Notify(damageContext);                                          // 유니크가 IsCritical 을 켤 기회

    if (damageContext.IsCritical)
    {
        damageContext.Damage *= damageContext.CriticalDamageMultiplier;                    // 알림 뒤에 한 번만
    }

    ApplyDamageContext(target, damageContext);   // 대상 단계: DamageModifying → 감소 비율 → DamageApplying → HealthController
    return damageContext;
}

// Battle
public DamageContext BaseAttack(Hero attacker, Hero target)
{
    attacker.IncreaseAttackCount();   // 평타 횟수 조건이 읽으니 알리기 전에 센다
    return DamageCalculator.DealBaseAttack(attacker, target);
}
```

> 그림: 다섯 번째 평타 한 번의 순서도 (누가 누구를 부르나, 곱하기의 예전 위치와 지금 위치) — [html 버전](unique-mod-eca.html)

**무엇이 좋아졌나.** 다시 계산하는 함수 방식과 비교한 세 가지다.

| 좋아진 점 | 다시 계산하는 방식이었다면 |
|---|---|
| **이중 적용이 없다.** 배율을 곱하는 곳이 알림 뒤 한 곳뿐이다 | 이미 치명타로 시작한 공격은 만들 때 한 번(10 → 20), 다시 계산할 때 또 한 번(20 → 40) 곱해진다. 막으려면 "곱했나" 표시가 또 필요하다. 판단은 표시(`IsCritical`)만 하고, 계산은 입력이 다 정해진 뒤 한 번 한다 |
| **`-ing` 사건의 약속을 지킨다.** 알릴 때의 `DamageContext`는 결과가 아니라 주문서다 | 결과를 먼저 만들고 알리면, "결과가 정해지기 전에 바꿀 기회를 준다"는 `BaseAttacking`의 약속이 깨진다 |
| **외울 순서가 없다.** 부르는 쪽은 `DealBaseAttack` 하나만 부른다 | 평타를 만드는 곳마다 "알린 뒤 다시 계산하기"를 기억해야 한다. 순서를 부르는 쪽이 외워야 하는 시간적 결합(temporal coupling)이다 |

## 6. 바꾸기 전과 뒤

| | 바꾸기 전 (유니크 하나 = class 하나) | 바꾼 뒤 (ECA + SO 표) |
|---|---|---|
| 유니크의 정체 | class 하나 | 표의 줄 하나 |
| 사건 · 조건 · 효과 | class 안에 한 덩어리 | 사건은 enum 칸, 조건 · 효과는 끼우는 조각 |
| 숫자 (5, 0.1, 1) | 코드의 생성자 호출 | 표의 값 칸 |
| 구독 · 해제 | class마다 한 쌍 | `UniqueMod` 한 곳 |
| 발동 기록 | 각 class가 직접 | `UniqueMod`가 효과 뒤에 |
| 평타 피해 순서 | 알림은 `Battle`, 치명타 계산은 `DamageCalculator`로 나뉨 | `DamageCalculator.DealBaseAttack` 한 곳 |

유니크를 더할 때 고치는 곳도 달라졌다.

| 더하는 것 | 바꾸기 전 | 바꾼 뒤 |
|---|---|---|
| 숫자만 다른 유니크 (예: 세 번째 평타마다 치명타) | `case` 하나 + 생성자 숫자 | `EUniqueType` 값 하나 + 표 줄 하나 |
| 있는 조각의 새 조합 (예: 쓰러질 피해일 때 받는 피해 감소) | class 하나 새로 | `EUniqueType` 값 하나 + 표 줄 하나 |
| 새 판단 · 새 효과 | class 하나 새로 | 조각 class 하나 + 팩토리 `case` 하나 + enum 값 하나 |
| 새 사건 | 사건을 구독할 class마다 | `ETriggerType` 값 하나 + `UniqueMod.Attach` / `Detach`의 `case` |

`EUniqueType`은 이제 "게임에 있는 유니크 이름표"일 뿐이라 숫자가 빠졌다(`EveryFifthBaseAttackCritical` → `EveryNthBaseAttackCritical`, `DamageTakenReduction10` → `DamageTakenReduction`). 5와 10%는 표에 있다. 표에 저장되는 enum은 Unity가 이름이 아니라 숫자로 저장하므로, 새 값은 맨 끝에만 붙인다 (공식 문서).

## 7. 검사기는 그대로 성공해야 한다

리팩토링 전 동작을 고정해 둔 검사기(특성 테스트, characterization test)는 이번 작업 내내 시나리오 여덟 개의 **정답 값을 한 줄도 바꾸지 않았다.** 조각으로 옮긴 뒤에도, 표로 옮긴 뒤에도 모두 성공했다.

표가 생기면서 검사기에 칸 하나를 더했다. 비워 두면 검사기가 코드로 만든 정답 표를 쓰고, SO 에셋을 넣으면 그 에셋으로 돈다. 그러면 검사기가 코드뿐 아니라 **기획 데이터(에셋 값)가 맞는지**도 확인한다. 치명상 버티기 효과의 읽는 법을 일부러 Int로 바꿔 넣자, 치명상 버티기를 쓰는 시나리오 다섯 개가 장착 순간 `InvalidOperationException`으로 멈추고 나머지 셋은 그대로 성공했다.

## 정리

1. 유니크 하나 = class 하나면, 사건 · 조건 · 효과가 class 안에 한 덩어리라 비슷한 판단을 유니크마다 다시 짠다
2. ECA로 쪼갠다. 함수 틀(`UniqueMod.OnTriggered`)은 하나, 괄호 안(조건)과 본문(효과)에 끼울 조각을 따로 만든다
3. 효과가 아무것도 안 하고 끝날 수 있으면 그 "만약"은 조건이다. 조건은 읽기만 하고, 기록은 조립기가 효과 뒤에 한다
4. 부를 때마다 달라지는 값은 메서드 매개변수, 안 바뀌는 값은 생성자
5. 조립 설계도는 SO 표의 줄 하나. 키 대신 줄 안에 조건 · 효과를 담고, 값은 문자열 + 읽는 법
6. 문자열은 조립할 때 한 번 풀고, 적힌 읽는 법과 코드가 원하는 타입이 다르면 장착 순간 예외
7. 피해 순서는 중재자 한 곳이 갖는다. 사건을 먼저 알리고, 그 결과를 쓰는 계산은 알림 뒤에 한 번만
8. 검사기의 정답 값은 그대로 두고, 에셋을 넣어 기획 데이터까지 확인한다

## 더 보기

- [유니크가 늘 때마다 if가 쌓인다 — Observer 구독으로 옮기기](unique-mod-observer.md) — 이 노트의 첫 단계. 사건을 두 단계로 나눈 이유, 사용 기록의 위치
- [피해는 어디로 들어오나 — 중재자와 HealthController](damage-mediator.md) — 피해가 체력에 닿는 문을 하나로 모은 단계
